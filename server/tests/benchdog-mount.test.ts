// The Benchdog admin API and the dashboard in the Kiln server (plan docs/plans/benchdog-iam.md,
// work items 2 and 6). `@benchdog-ts/api-tests` is not on npm, so a few route tests check the
// mount: GET /me, a PUT of a flag, a 403 and a 401. The roles come from the teams of the GitHub
// org (ADR "Kiln takes roles from GitHub org teams"), on the fake GitHub API of github-org.ts.
// Then the CSRF rule, the origins, the files of the dashboard, and the in-process client of Kiln
// (D9).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import type { Telemetry } from '@kiln/telemetry'
import { fakeReceiver, spansOf, type Receiver } from '@kiln/telemetry/testing'
import { SESSION_COOKIE } from '../src/access.ts'
import { createApp } from '../src/app.ts'
import { orgRoles } from '../src/org-roles.ts'
import { createSession } from '../src/sessions.ts'
import { startServerTelemetry } from '../src/telemetry.ts'
import { fakeGitHub, GITHUB_API, INSTALLATION_TOKEN, ORG } from './github-org.ts'
import { ENV, ORIGIN, migratedDatabase, serverDeps, T0 } from './support.ts'

const PUBLIC = 'https://kiln-api.ember-workbench.dev'
const SERVICE_TOKEN = 'bd_service_0123456789abcdef0123456789abcdef'
const SOURCE = {
  ...ENV,
  KILN_PUBLIC_URL: PUBLIC,
  KILN_BENCHDOG_URL: `${PUBLIC}/benchdog/api`,
  KILN_BENCHDOG_TOKEN: SERVICE_TOKEN,
}
const FLAG = { key: 'list.dense', enabled: true, tags: ['client'], gates: { boolean: true } }
/** The org: joe is in kiln-admins, ana in kiln-members, olga is an org owner. */
const TEAMS = {
  'kiln-admins': ['joe'],
  'kiln-members': ['ana'],
  'benchdog-admins': ['dee'],
  'benchdog-approvers': ['eve'],
  'benchdog-editors': ['fay', 'gus'],
  'benchdog-viewers': ['gus', 'vic'],
}
const ORG_REFUSAL = 'Access is managed in the GitHub org Ember-Workbench: add the person to a team'

describe('the Benchdog admin API and dashboard in the Kiln server', () => {
  let db: KilnDatabase
  beforeEach(async () => {
    db = (await migratedDatabase()).db
  }, 30_000)

  function server(source: Record<string, string> = SOURCE, answers: Response[] = []) {
    const made = serverDeps(db, answers, source)
    const github = fakeGitHub({ owners: ['olga'], teams: structuredClone(TEAMS) })
    let clock = T0
    const app = createApp({
      ...made.deps,
      grants: orgRoles({
        org: ORG,
        kilnPrefix: 'kiln-',
        benchdogPrefix: 'benchdog-',
        apiUrl: GITHUB_API,
        token: async () => INSTALLATION_TOKEN,
        fetch: github.fetch,
        now: () => clock,
      }),
    })
    const sessionOf = async (login: string) =>
      (await createSession(db, { login, node_id: `U_${login}` }, T0)).session
    const call = (
      method: string,
      path: string,
      headers: Record<string, string> = {},
      body?: unknown,
    ) =>
      app.fetch(
        new Request(`${PUBLIC}${path}`, {
          method,
          headers: {
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...headers,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      )
    const bearer = async (login: string) => ({ authorization: `Bearer ${await sessionOf(login)}` })
    const cookie = async (login: string) => ({
      cookie: `${SESSION_COOKIE}=${await sessionOf(login)}`,
    })
    const putFlag = (headers: Record<string, string>) =>
      call('PUT', `/benchdog/api/environments/production/flags/${FLAG.key}`, headers, {
        flag: FLAG,
        reason: 'Turn on the dense list',
      })
    const later = (ms: number) => void (clock += ms)
    return { app, call, bearer, cookie, putFlag, github, ...made, later }
  }

  describe('the admin API at /benchdog/api', () => {
    it('answers 401 with no session', async () => {
      const { call } = server()
      expect((await call('GET', '/benchdog/api/me')).status).toBe(401)
      expect((await call('GET', '/benchdog/api/environments/production/flags')).status).toBe(401)
    })

    it('gives GET /me the role of an owner: admin in the environment of the flags', async () => {
      const { call, bearer } = server()
      const res = await call('GET', '/benchdog/api/me', await bearer('joe'))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ user: { id: 'joe' }, roles: { production: 'admin' } })
      const authz = await call('GET', '/benchdog/api/authz/me', await bearer('joe'))
      const { permissions } = (await authz.json()) as { permissions: Record<string, string[]> }
      expect(permissions['production']).toContain('authz.grant.write')
    })

    it('lets an owner PUT a flag, with the owner as the actor of the audit entry', async () => {
      const { call, bearer, putFlag } = server()
      expect((await putFlag(await bearer('joe'))).status).toBe(200)
      const res = await call(
        'GET',
        '/benchdog/api/environments/production/audit',
        await bearer('joe'),
      )
      const { entries } = (await res.json()) as { entries: { actor: { id: string } }[] }
      expect(entries.map(entry => entry.actor.id)).toEqual(['joe'])
    })

    it('answers 403 to a user with no grant, for a read and for a write', async () => {
      const { call, bearer, putFlag } = server()
      const headers = await bearer('mallory')
      expect(await (await call('GET', '/benchdog/api/me', headers)).json()).toEqual({
        user: { id: 'mallory' },
        roles: {},
      })
      expect(
        (await call('GET', '/benchdog/api/environments/production/flags', headers)).status,
      ).toBe(403)
      expect((await putFlag(headers)).status).toBe(403)
      expect((await call('GET', '/benchdog/api/authz/grants', headers)).status).toBe(403)
    })

    it('gives GET /me the role of each Benchdog team, the higher of two, and admin to an org owner', async () => {
      const { call, bearer } = server()
      const roleOf = async (login: string) =>
        (
          (await (await call('GET', '/benchdog/api/me', await bearer(login))).json()) as {
            roles: Record<string, string>
          }
        ).roles
      for (const [login, role] of [
        ['dee', 'admin'],
        ['eve', 'approver'],
        ['fay', 'editor'],
        ['gus', 'editor'],
        ['vic', 'viewer'],
        ['olga', 'admin'],
      ] as const)
        expect([login, await roleOf(login)]).toEqual([login, { production: role }])
    })

    it('lets an editor PUT a flag, and refuses a viewer', async () => {
      const { bearer, putFlag } = server()
      expect((await putFlag(await bearer('vic'))).status).toBe(403)
      expect((await putFlag(await bearer('fay'))).status).toBe(200)
    })

    it('gives kiln-members no dashboard permission, and a Benchdog role no Kiln permission', async () => {
      const { call, bearer, putFlag } = server()
      expect((await putFlag(await bearer('ana'))).status).toBe(403)
      expect((await call('GET', '/operate', await bearer('dee'))).status).toBe(403)
    })

    it('answers 503 when GitHub fails, with no role of before the error', async () => {
      const { call, bearer, putFlag, github, later, logs } = server()
      const fay = await bearer('fay')
      expect((await putFlag(fay)).status).toBe(200)
      github.org.failing = 502
      later(5 * 60_000)
      expect((await putFlag(fay)).status).toBe(503)
      const me = await call('GET', '/benchdog/api/me', fay)
      expect([me.status, await me.json()]).toEqual([
        503,
        {
          error: 'GitHub did not give the roles, so the server refuses access',
          title: 'GitHub did not give the roles, so the server refuses access',
        },
      ])
      expect((await call('GET', '/operate', await bearer('joe'))).status).toBe(503)
      expect(logs.some(line => line.startsWith('roles: GitHub GET /orgs/'))).toBe(true)
      expect(logs.join('\n')).not.toContain(INSTALLATION_TOKEN)
    })

    it('ends the role of a person that leaves the team within the cache period of 5 minutes', async () => {
      const { bearer, putFlag, github, later } = server()
      const fay = await bearer('fay')
      expect((await putFlag(fay)).status).toBe(200)
      github.org.teams!['benchdog-editors'] = ['gus']
      later(5 * 60_000 - 1)
      expect((await putFlag(fay)).status).toBe(200)
      later(1)
      expect((await putFlag(fay)).status).toBe(403)
    })

    it('lets the service token write flags, and refuses each authz route to it', async () => {
      const { call, putFlag } = server()
      const service = { authorization: `Bearer ${SERVICE_TOKEN}` }
      expect((await putFlag(service)).status).toBe(200)
      expect(await (await call('GET', '/benchdog/api/me', service)).json()).toEqual({
        user: { id: 'kiln:server' },
        roles: { production: 'editor' },
      })
      for (const path of ['/authz/grants', '/authz/roles', '/authz/audit', '/authz/users'])
        expect([path, (await call('GET', `/benchdog/api${path}`, service)).status]).toEqual([
          path,
          403,
        ])
      const grant = await call('POST', '/benchdog/api/authz/grants', service, {
        grant: { subject: 'kiln:server', role: 'owner' },
        reason: 'Take over',
      })
      expect(grant.status).toBe(403)
    })

    it('refuses each grant and revoke of the Access pages with a 400: the GitHub org gives the roles', async () => {
      const { call, bearer } = server()
      const joe = await bearer('joe')
      for (const [path, grant] of [
        ['/grants', { subject: 'kiln:server', role: 'owner' }],
        ['/grants', { subject: 'mallory', role: 'owner' }],
        ['/grants/revoke', { subject: 'joe', role: 'owner' }],
      ] as const) {
        const res = await call('POST', `/benchdog/api/authz${path}`, joe, {
          grant,
          reason: 'Change the access',
        })
        expect([path, res.status, await res.json()]).toEqual([
          path,
          400,
          { error: ORG_REFUSAL, title: ORG_REFUSAL },
        ])
      }
      const read = await call('GET', '/benchdog/api/authz/grants?subject=kiln%3Aserver', joe)
      expect(await read.json()).toEqual({ grants: [] })
      const mallory = await call('GET', '/benchdog/api/me', await bearer('mallory'))
      expect(await mallory.json()).toEqual({ user: { id: 'mallory' }, roles: {} })
    })

    it('shows an owner the grants of a login from the GitHub org on the Access pages', async () => {
      const { call, bearer } = server()
      const joe = await bearer('joe')
      const res = await call('GET', '/benchdog/api/authz/grants?subject=ana', joe)
      expect(await res.json()).toEqual({ grants: [{ subject: 'ana', role: 'team-member' }] })
      expect(await (await call('GET', '/benchdog/api/authz/grants', joe)).json()).toEqual({
        grants: [],
      })
    })
  })

  describe('the CSRF rule', () => {
    it('refuses an unsafe request by cookie with no Origin, or another origin', async () => {
      const { cookie, putFlag } = server()
      const headers = await cookie('joe')
      const refused = await putFlag(headers)
      expect(refused.status).toBe(403)
      const reason = 'Send this request from the dashboard'
      expect(await refused.json()).toEqual({ error: reason, title: reason })
      expect(
        (await putFlag({ ...headers, origin: 'https://evil.ember-workbench.dev' })).status,
      ).toBe(403)
      expect((await putFlag({ ...headers, origin: ORIGIN })).status).toBe(403)
    })

    it('lets an unsafe request by cookie from the origin of the server, and each read by cookie', async () => {
      const { call, cookie, putFlag } = server()
      const headers = await cookie('joe')
      expect((await putFlag({ ...headers, origin: PUBLIC })).status).toBe(200)
      expect((await call('GET', '/benchdog/api/me', headers)).status).toBe(200)
      for (const method of ['POST', 'PATCH', 'DELETE'])
        expect(
          (await call(method, `/benchdog/api/environments/production/flags/${FLAG.key}`, headers))
            .status,
        ).toBe(403)
    })

    it('lets an unsafe request with a bearer token and no Origin', async () => {
      const { bearer, putFlag } = server()
      expect((await putFlag(await bearer('joe'))).status).toBe(200)
    })

    it('refuses each unsafe request by cookie when the server has no KILN_PUBLIC_URL', async () => {
      const { KILN_PUBLIC_URL: _, ...source } = SOURCE
      const { cookie, putFlag } = server(source)
      expect((await putFlag({ ...(await cookie('joe')), origin: PUBLIC })).status).toBe(403)
    })
  })

  describe('the origins and CORS', () => {
    it('allows the origin of the server on /benchdog/* only', async () => {
      const { call, bearer } = server()
      const joe = await bearer('joe')
      expect((await call('GET', '/benchdog/api/me', { ...joe, origin: PUBLIC })).status).toBe(200)
      expect((await call('GET', '/operate', { ...joe, origin: PUBLIC })).status).toBe(403)
    })

    it('refuses the origins of the PWA on /benchdog/*, and keeps them on the Kiln routes', async () => {
      const { call, bearer } = server()
      const joe = await bearer('joe')
      expect((await call('GET', '/benchdog/api/me', { ...joe, origin: ORIGIN })).status).toBe(403)
      const preflight = await call('OPTIONS', '/operate', {
        origin: ORIGIN,
        'access-control-request-method': 'PUT',
      })
      // PUT is for the team livery of the White label screen (PUT /team/livery, TP-9).
      expect(preflight.headers.get('access-control-allow-methods')).toBe('GET,POST,PUT')
    })
  })

  describe('the dashboard at /benchdog/', () => {
    it('serves index.html at /benchdog/ and sends /benchdog there', async () => {
      const { call } = server()
      const page = await call('GET', '/benchdog/')
      expect(page.status).toBe(200)
      expect(page.headers.get('content-type')).toMatch(/^text\/html/)
      expect(page.headers.get('x-frame-options')).toBe('DENY')
      expect(await page.text()).toContain('<title>Benchdog</title>')
      const moved = await call('GET', '/benchdog')
      expect([moved.status, moved.headers.get('location')]).toEqual([308, '/benchdog/'])
    })

    it('serves each file of the dashboard, and no other file', async () => {
      const { call } = server()
      const page = await (await call('GET', '/benchdog/')).text()
      const script = /src="\.\/(assets\/main-[^"]+\.js)"/.exec(page)![1]!
      const res = await call('GET', `/benchdog/${script}`)
      expect([res.status, res.headers.get('content-type')]).toEqual([
        200,
        'text/javascript; charset=utf-8',
      ])
      for (const path of [
        // `Request` removes these dot segments, so the path is not under /benchdog/.
        '/benchdog/../package.json',
        '/benchdog/%2e%2e/index.js',
        // An encoded slash stays, so this path goes to the files of the dashboard.
        '/benchdog/..%2fpackage.json',
        '/benchdog/nope.js',
      ])
        expect([path, (await call('GET', path)).status]).toEqual([path, 404])
    })
  })

  describe('the Observe pages', () => {
    const CLICKHOUSE = 'http://benchdog:pw@clickhouse.railway.internal:8123'
    const range = 'environment=production&from=2026-12-15T00:00:00Z&to=2026-12-15T01:00:00Z'

    it('has no Observe data with no KILN_OBSERVE_CLICKHOUSE_URL', async () => {
      const { call, bearer } = server()
      const joe = await bearer('joe')
      const capabilities = await call('GET', '/benchdog/api/capabilities', joe)
      expect(await capabilities.json()).toMatchObject({ observe: false })
      expect((await call('GET', `/benchdog/api/observe/logs?${range}`, joe)).status).toBe(404)
    })

    it('reads the Observe data from ClickHouse when KILN_OBSERVE_CLICKHOUSE_URL is set', async () => {
      const { call, bearer, sent } = server(
        { ...SOURCE, KILN_OBSERVE_CLICKHOUSE_URL: CLICKHOUSE },
        [new Response('')],
      )
      const joe = await bearer('joe')
      const capabilities = await call('GET', '/benchdog/api/capabilities', joe)
      expect(await capabilities.json()).toMatchObject({ observe: true })
      const logs = await call('GET', `/benchdog/api/observe/logs?${range}`, joe)
      expect([logs.status, await logs.json()]).toEqual([200, { logs: [] }])
      expect(sent.map(s => new URL(s.url).origin)).toEqual([
        'http://clickhouse.railway.internal:8123',
      ])
      expect(sent[0]!.url).not.toContain('pw')
    })

    it('lets the roles of the dashboard decide who reads the Observe data', async () => {
      const { call, bearer } = server({ ...SOURCE, KILN_OBSERVE_CLICKHOUSE_URL: CLICKHOUSE }, [
        new Response(''),
      ])
      // benchdog-viewers have observe.read. kiln-members and a person of no team do not.
      expect(
        (await call('GET', `/benchdog/api/observe/logs?${range}`, await bearer('vic'))).status,
      ).toBe(200)
      for (const login of ['ana', 'mallory'])
        expect([
          login,
          (await call('GET', `/benchdog/api/observe/logs?${range}`, await bearer(login))).status,
        ]).toEqual([login, 403])
    })
  })

  describe('the flag checks of Kiln on the spans', () => {
    let telemetry: Telemetry | null = null
    let receiver: Receiver | null = null
    afterEach(async () => {
      await telemetry?.shutdown()
      await receiver?.close()
      telemetry = null
      receiver = null
    })

    it('puts the variation of each flag of GET /flags on the span of the request', async () => {
      receiver = await fakeReceiver()
      telemetry = startServerTelemetry(
        { ...SOURCE, KILN_OTLP_ENDPOINT: receiver.url },
        { batch: false },
      )
      const { call, bearer, putFlag } = server()
      const joe = await bearer('joe')
      expect((await putFlag(joe)).status).toBe(200)
      expect((await call('GET', '/flags', joe)).status).toBe(200)
      await telemetry!.flush()
      const span = spansOf(receiver).find(span => span.name === 'GET /flags')
      expect(span?.attributes).toHaveProperty(`feature_flag.${FLAG.key}`)
    })
  })

  describe('the in-process client (D9)', () => {
    it('sends the calls of Kiln to its own Benchdog in the process, not to the network', async () => {
      const { call, bearer, putFlag, sent, logs } = server()
      const joe = await bearer('joe')
      expect((await putFlag(joe)).status).toBe(200)
      const flags = await call('GET', '/flags', joe)
      expect(((await flags.json()) as { flags: Record<string, unknown> }).flags).toHaveProperty(
        FLAG.key,
      )
      const operate = await call('GET', '/operate', joe)
      expect(operate.status).toBe(200)
      expect(JSON.stringify(await operate.json())).toContain(FLAG.key)
      expect(sent.filter(s => s.url.startsWith(PUBLIC))).toEqual([])
      // The log has the routes, and no token.
      expect(
        logs.some(line => line.startsWith('GET /benchdog/api/environments/production/flags')),
      ).toBe(true)
      expect(logs.join('\n')).not.toContain(SERVICE_TOKEN)
      expect(logs.join('\n')).not.toContain(joe.authorization.slice('Bearer '.length))
    })
  })
})
