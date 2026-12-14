// The Benchdog admin API and the dashboard in the Kiln server (plan docs/plans/benchdog-iam.md,
// work items 2 and 6). `@benchdog-ts/api-tests` is not on npm, so a few route tests check the
// mount: GET /me, a PUT of a flag, a 403 and a 401. Then the CSRF rule, the origins, the files of
// the dashboard, and the in-process client of Kiln (D9).
import { beforeEach, describe, expect, it } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { SESSION_COOKIE } from '../src/access.ts'
import { createApp } from '../src/app.ts'
import { createSession } from '../src/sessions.ts'
import { ENV, ORIGIN, migratedDatabase, serverDeps, T0 } from './support.ts'

const PUBLIC = 'https://kiln-api.ember-workbench.dev'
const SERVICE_TOKEN = 'bd_service_0123456789abcdef0123456789abcdef'
const SOURCE = {
  ...ENV,
  KILN_OWNERS: 'joe',
  KILN_PUBLIC_URL: PUBLIC,
  KILN_BENCHDOG_URL: `${PUBLIC}/benchdog/api`,
  KILN_BENCHDOG_TOKEN: SERVICE_TOKEN,
}
const FLAG = { key: 'list.dense', enabled: true, tags: ['client'], gates: { boolean: true } }

describe('the Benchdog admin API and dashboard in the Kiln server', () => {
  let db: KilnDatabase
  beforeEach(async () => {
    db = (await migratedDatabase()).db
  }, 30_000)

  function server(source: Record<string, string> = SOURCE) {
    const made = serverDeps(db, [], source)
    const app = createApp(made.deps)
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
    return { app, call, bearer, cookie, putFlag, ...made }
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

    it('gives an admin of a team no dashboard permission', async () => {
      const { call, bearer, putFlag } = server()
      const joe = await bearer('joe')
      await call('POST', '/teams/KLN/members', joe, { login: 'ana', role: 'admin' })
      expect((await putFlag(await bearer('ana'))).status).toBe(403)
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

    it('refuses a grant to the service principal with a 400, and stores no grant', async () => {
      const { call, bearer } = server()
      const joe = await bearer('joe')
      const res = await call('POST', '/benchdog/api/authz/grants', joe, {
        grant: { subject: 'kiln:server', role: 'owner' },
        reason: 'Give the service token each permission',
      })
      expect(res.status).toBe(400)
      const read = await call('GET', '/benchdog/api/authz/grants?subject=kiln%3Aserver', joe)
      expect(await read.json()).toEqual({ grants: [] })
    })

    it('lets an owner read the grants: the bootstrap of KILN_OWNERS is there', async () => {
      const { call, bearer } = server()
      const res = await call('GET', '/benchdog/api/authz/grants', await bearer('joe'))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({
        grants: [{ subject: 'joe', role: 'owner', effect: 'allow' }],
      })
    })
  })

  describe('the CSRF rule', () => {
    it('refuses an unsafe request by cookie with no Origin, or another origin', async () => {
      const { cookie, putFlag } = server()
      const headers = await cookie('joe')
      const refused = await putFlag(headers)
      expect(refused.status).toBe(403)
      expect(await refused.json()).toEqual({ error: 'Send this request from the dashboard' })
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
        '/benchdog/../package.json',
        '/benchdog/%2e%2e/index.js',
        '/benchdog/nope.js',
      ])
        expect([path, (await call('GET', path)).status]).toEqual([path, 404])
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
