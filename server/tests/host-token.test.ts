// The token of a host app (ADR 0015): an ES256 JWT that lives 60 seconds. Kiln takes the login of
// it, and the roles come from the source of KILN_ROLES as for each other sign-in.
import { randomUUID } from 'node:crypto'
import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { SESSION_COOKIE } from '../src/access.ts'
import { createApp } from '../src/app.ts'
import { HOST_TOKEN_SECONDS, hostIdentity } from '../src/host-token.ts'
import { orgRoles, rolesSource } from '../src/org-roles.ts'
import { Role } from '../src/policy.ts'
import { roomHooks } from '../src/rooms.ts'
import { createSession, ROOM_TOKEN_SECONDS, takeRoomToken } from '../src/sessions.ts'
import { fakeGitHub, GITHUB_API, INSTALLATION_TOKEN, ORG } from './github-org.ts'
import { claimsOf, HOST, hostApp, hostKey, JWKS_URL, sign, signHmac, unsigned } from './host-app.ts'
import { addMembers, ENV, grantStoreOn, migratedDatabase, serverDeps, T0 } from './support.ts'

const PUBLIC = 'https://kiln-api.ember-workbench.dev'
const SERVICE_TOKEN = 'bd_service_0123456789abcdef0123456789abcdef'

let host: ReturnType<typeof hostApp>
beforeEach(() => {
  // Only the date: `jose` checks `exp` with the clock of the computer.
  vi.setSystemTime(T0)
  host = hostApp()
  host.serve()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the check of a host token', () => {
  const logs: string[] = []
  const identity = () => hostIdentity({ issuer: HOST, log: line => void logs.push(line) })
  const userOf = (token: string) => identity().userOf(token)
  const key = () => host.state.keys[0]!

  it('gives the login with the case of GitHub, and the node ID', async () => {
    expect(await userOf(host.token('OctoCat'))).toEqual({ id: 'OctoCat', nodeId: 'U_OctoCat' })
    expect(host.state.reads).toEqual([JWKS_URL])
  })

  it('refuses a wrong issuer, a wrong audience and no audience', async () => {
    for (const more of [
      { iss: 'https://evil.example' },
      { iss: `${HOST}/` },
      { iss: undefined },
      { aud: 'benchdog' },
      { aud: undefined },
      // A token for two services: the other one could send it here.
      { aud: ['kiln', 'benchdog'] },
    ])
      expect([more, await userOf(host.token('ana', more))]).toEqual([more, null])
  })

  it('refuses each algorithm but ES256', async () => {
    const claims = claimsOf('ana')
    const publicKey = JSON.stringify(key().jwk)
    expect(await userOf(signHmac(claims, key().kid, publicKey))).toBeNull()
    expect(await userOf(unsigned(claims))).toBeNull()
    expect(await userOf(sign(claims, key(), { alg: 'ES384' }))).toBeNull()
    expect(await userOf(sign(claims, key(), { alg: 'none' }))).toBeNull()
    // A good signature with a key that the host has.
    const other = hostKey('key-384', 'ES384')
    host.state.keys.push(other)
    expect(await userOf(sign(claims, other))).toBeNull()
  })

  it('refuses a key that the host does not have, also with the kid of a good key', async () => {
    expect(await userOf(sign(claimsOf('ana'), hostKey('key-2')))).toBeNull()
    expect(await userOf(sign(claimsOf('ana'), hostKey(key().kid)))).toBeNull()
    // A key in the header of the token is not a key of the host.
    const other = hostKey('key-3')
    expect(await userOf(sign(claimsOf('ana'), other, { jwk: other.jwk }))).toBeNull()
  })

  it('refuses a changed payload and a changed signature', async () => {
    const [header, , signature] = host.token('ana').split('.')
    const payload = Buffer.from(JSON.stringify(claimsOf('joe'))).toString('base64url')
    expect(await userOf(`${header}.${payload}.${signature}`)).toBeNull()
    const [h, p] = host.token('ana').split('.')
    expect(await userOf(`${h}.${p}.${host.token('joe').split('.')[2]}`)).toBeNull()
    expect(await userOf(`${h}.${p}.AAAA`)).toBeNull()
  })

  it('refuses a token after 60 seconds, and a token that lives longer or has no end', async () => {
    const token = host.token('ana')
    vi.setSystemTime(T0 + (HOST_TOKEN_SECONDS - 1) * 1000)
    expect(await userOf(token)).toMatchObject({ id: 'ana' })
    vi.setSystemTime(T0 + HOST_TOKEN_SECONDS * 1000)
    expect(await userOf(token)).toBeNull()
    vi.setSystemTime(T0)
    const iat = T0 / 1000
    for (const more of [
      { exp: iat + 3600 },
      { exp: undefined },
      { iat: undefined },
      { iat: 'now' },
      // A token of tomorrow.
      { iat: iat + 86_400, exp: iat + 86_460 },
    ])
      expect([more, await userOf(host.token('ana', more))]).toEqual([more, null])
  })

  it('refuses a token with no login, or with a login that is not of GitHub', async () => {
    for (const login of [
      undefined,
      '',
      7,
      ['ana'],
      // The principals of the server and of an agent have a colon, and no GitHub login has one.
      'kiln:server',
      'agent:bot',
      'ana/../joe',
      'ana ',
    ])
      expect([login, await userOf(host.token('ana', { login }))]).toEqual([login, null])
  })

  it('refuses a token with no GitHub ID or no node ID', async () => {
    for (const more of [
      { sub: undefined },
      { sub: 'ana' },
      { sub: 'gh:' },
      { sub: 'gh:x' },
      { node_id: undefined },
      { node_id: '' },
    ])
      expect([more, await userOf(host.token('ana', more))]).toEqual([more, null])
  })

  it('reads the key set one time, and again when the host has a new key', async () => {
    const same = identity()
    expect(await same.userOf(host.token('ana'))).not.toBeNull()
    expect(await same.userOf(host.token('bo'))).not.toBeNull()
    expect(host.state.reads.length).toBe(1)
    host.state.keys = [hostKey('key-2')]
    vi.setSystemTime(T0 + 60_000)
    expect(await same.userOf(host.token('ana'))).not.toBeNull()
    expect(host.state.reads.length).toBe(2)
  })

  it('keeps the key set for 10 minutes, and reads it again for a new key after 30 seconds', async () => {
    const same = identity()
    const removed = key()
    expect(await same.userOf(host.token('ana'))).not.toBeNull()
    host.state.keys = [hostKey('key-2')]
    vi.setSystemTime(T0 + 29_000)
    expect(await same.userOf(host.token('ana'))).toBeNull()
    vi.setSystemTime(T0 + 599_000)
    expect(await same.userOf(sign(claimsOf('ana'), removed))).not.toBeNull()
    vi.setSystemTime(T0 + 600_000)
    expect(await same.userOf(sign(claimsOf('ana'), removed))).toBeNull()
  })

  it('answers 503 when the connection to the host fails, and logs no token', async () => {
    host.state.failing = new TypeError('fetch failed')
    const token = host.token('ana')
    await expect(userOf(token)).rejects.toMatchObject({ status: 503 })
    expect(logs).toEqual(['host token: the key set of the host did not load: fetch failed'])
    expect(logs.join()).not.toContain(token)
  })

  it('refuses the token when the key set times out or answers with an error status', async () => {
    for (const failing of [new DOMException('The operation timed out', 'TimeoutError'), 500]) {
      host.state.failing = failing
      expect([failing, await userOf(host.token('ana'))]).toEqual([failing, null])
    }
  })
})

describe('the routes with a host token', () => {
  let db: KilnDatabase
  let pglite: PGlite
  beforeEach(async () => {
    ;({ db, pglite } = await migratedDatabase())
  }, 30_000)

  /** The server with KILN_ROLES=benchdog: joe is an org owner, octocat and dee are members. */
  function server(more: Record<string, string> = { KILN_HOST_ISSUER: HOST }) {
    const store = grantStoreOn(pglite)
    const github = fakeGitHub({ owners: ['Joe'], members: ['OctoCat', 'dee'] })
    const org = orgRoles({
      org: ORG,
      kilnPrefix: 'kiln-',
      benchdogPrefix: 'benchdog-',
      apiUrl: GITHUB_API,
      token: async () => INSTALLATION_TOKEN,
      fetch: github.fetch,
      now: () => T0,
    })
    const grants = rolesSource('benchdog', org, store)
    const made = serverDeps(db, [], {
      ...ENV,
      KILN_PUBLIC_URL: PUBLIC,
      KILN_BENCHDOG_TOKEN: SERVICE_TOKEN,
      KILN_ROLES: 'benchdog',
      ...more,
    })
    const app = createApp({ ...made.deps, grants, accessStore: { store, org } })
    const call = (
      method: string,
      path: string,
      bearer?: string,
      headers: Record<string, string> = {},
      body?: unknown,
    ) =>
      app.fetch(
        new Request(`${PUBLIC}${path}`, {
          method,
          headers: {
            ...(bearer === undefined ? {} : { authorization: `Bearer ${bearer}` }),
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...headers,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      )
    return { ...made, call, store, github, grants }
  }
  const sessionOf = async (login: string) =>
    (await createSession(db, { login, node_id: `U_${login}` }, T0)).session

  it('opens a guarded route and a route of a login, by the role of the grants', async () => {
    const { call, store } = server()
    await addMembers(db, [{ team: 'KLN', login: 'x' }])
    expect((await call('GET', '/operate', host.token('OctoCat'))).status).toBe(403)
    // The store has each login in lower case, and the token has the case of GitHub.
    await store.grant({ subject: 'octocat', role: Role.Owner })
    expect((await call('GET', '/operate', host.token('OctoCat'))).status).toBe(200)
    const teams = await call('GET', '/teams', host.token('OctoCat'))
    expect(await teams.json()).toEqual({ teams: ['KLN'] })
    expect((await call('GET', '/operate', host.token('joe'))).status).toBe(200)
  })

  it('gives no role to a person who is not in the org, also with a stored grant', async () => {
    const { call, store } = server()
    await addMembers(db, [{ team: 'KLN', login: 'mallory' }])
    await store.grant({ subject: 'mallory', role: Role.Owner })
    await store.grant({ subject: 'mallory', role: Role.TeamAdmin })
    expect((await call('GET', '/operate', host.token('mallory'))).status).toBe(403)
    expect((await call('GET', '/export', host.token('mallory'))).status).toBe(403)
    expect(await (await call('GET', '/teams', host.token('mallory'))).json()).toEqual({ teams: [] })
    expect(
      (await call('GET', '/benchdog/api/environments/production/flags', host.token('mallory')))
        .status,
    ).toBe(403)
  })

  it('takes no role, no permission and no kind from the claims', async () => {
    const { call } = server()
    const token = host.token('dee', {
      roles: ['owner', 'kiln-server'],
      role: 'owner',
      permissions: ['kiln.*'],
      groups: ['owners'],
      gty: 'client-credentials',
      idtyp: 'app',
      scope: 'kiln:* flag:write',
    })
    expect((await call('GET', '/operate', token)).status).toBe(403)
    expect((await call('GET', '/benchdog/api/environments/production/flags', token)).status).toBe(
      403,
    )
  })

  it('answers 401 for a bad token, also next to a good cookie', async () => {
    const { call } = server()
    const cookie = `${SESSION_COOKIE}=${await sessionOf('Joe')}`
    const bad = host.token('Joe', { aud: 'benchdog' })
    for (const path of ['/operate', '/teams', '/benchdog/api/me'])
      expect([path, (await call('GET', path, bad, { cookie })).status]).toEqual([path, 401])
  })

  it('reads no host token from the cookie of the dashboard', async () => {
    const { call } = server()
    const cookie = `${SESSION_COOKIE}=${host.token('Joe')}`
    expect((await call('GET', '/benchdog/api/me', undefined, { cookie })).status).toBe(401)
    expect(host.state.reads).toEqual([])
  })

  it('answers 503 when the host does not answer, and a session works as before', async () => {
    const { call, logs } = server()
    host.state.failing = new TypeError('fetch failed')
    const token = host.token('Joe')
    for (const path of ['/operate', '/teams', '/benchdog/api/me'])
      expect([path, (await call('GET', path, token)).status]).toEqual([path, 503])
    expect((await call('GET', '/operate', await sessionOf('Joe'))).status).toBe(200)
    expect(logs.join('\n')).not.toContain(token)
  })

  it('is off with no issuer: the server reads no key set', async () => {
    const { call } = server({})
    expect((await call('GET', '/operate', host.token('Joe'))).status).toBe(401)
    expect((await call('GET', '/teams', host.token('Joe'))).status).toBe(401)
    expect((await call('POST', '/rooms/token', host.token('Joe'))).status).toBe(401)
    expect(host.state.reads).toEqual([])
  })

  it('leaves a session and the service token as they are: they read no key set', async () => {
    const { call } = server()
    expect((await call('GET', '/operate', await sessionOf('Joe'))).status).toBe(200)
    const me = await call('GET', '/benchdog/api/me', SERVICE_TOKEN)
    expect(await me.json()).toMatchObject({ user: { id: 'kiln:server' } })
    // The service has no login, so a route of a login refuses it as before.
    expect((await call('GET', '/teams', SERVICE_TOKEN)).status).toBe(401)
    expect(host.state.reads).toEqual([])
  })

  describe('the Benchdog API behind a gateway', () => {
    const FLAG = { key: 'list.dense', enabled: true, tags: ['client'], gates: { boolean: true } }
    const flagPath = `/benchdog/api/environments/production/flags/${FLAG.key}`
    const put = { flag: FLAG, reason: 'Turn on the dense list' }

    it('takes a read and a write with no Cookie and no Origin', async () => {
      const { call } = server()
      const me = await call('GET', '/benchdog/api/me', host.token('Joe'))
      expect(await me.json()).toEqual({ user: { id: 'Joe' }, roles: { production: 'admin' } })
      expect((await call('PUT', flagPath, host.token('Joe'), {}, put)).status).toBe(200)
      const audit = await call(
        'GET',
        '/benchdog/api/environments/production/audit',
        host.token('Joe'),
      )
      const { entries } = (await audit.json()) as { entries: { actor: { id: string } }[] }
      expect(entries.map(entry => entry.actor.id)).toEqual(['Joe'])
    })

    it('lets an owner give a role on the Access pages', async () => {
      const { call, store } = server()
      const grant = { subject: 'OctoCat', role: Role.Viewer }
      const given = await call(
        'POST',
        '/benchdog/api/authz/grants',
        host.token('Joe'),
        {},
        { grant, reason: 'Read the flags' },
      )
      expect(given.status).toBe(201)
      expect(await store.list()).toMatchObject([{ subject: 'octocat', role: 'viewer' }])
    })

    it('keeps the CSRF rule of the cookie: with no bearer token, a write needs the origin', async () => {
      const { call } = server()
      const cookie = `${SESSION_COOKIE}=${await sessionOf('Joe')}`
      expect((await call('PUT', flagPath, undefined, { cookie }, put)).status).toBe(403)
      expect((await call('PUT', flagPath, undefined, {}, put)).status).toBe(401)
    })

    it('refuses another origin, so the gateway must remove `Origin`', async () => {
      const { call } = server()
      const res = await call('PUT', flagPath, host.token('Joe'), { origin: HOST }, put)
      expect(res.status).toBe(403)
    })
  })

  describe('POST /rooms/token', () => {
    const roomToken = async (made: ReturnType<typeof server>, login: string) => {
      const res = await made.call('POST', '/rooms/token', host.token(login))
      expect([res.status, res.headers.get('cache-control')]).toEqual([200, 'no-store'])
      return (await res.json()) as { token: string; login: string; expires: number }
    }

    it('gives a token that opens one connection, in a short time', async () => {
      const made = server()
      const { token, login, expires } = await roomToken(made, 'OctoCat')
      expect(token).toMatch(/^r_[A-Za-z0-9_-]{32}$/)
      expect([login, expires]).toEqual(['OctoCat', ROOM_TOKEN_SECONDS])
      const late = await roomToken(made, 'OctoCat')
      let now = T0
      const hooks = roomHooks(db, () => now, made.grants)
      expect(await hooks.authenticate(token)).toEqual({ id: 'OctoCat', nodeId: 'U_OctoCat' })
      // A copy of a token that opened a connection opens no second one.
      expect(await hooks.authenticate(token)).toBeNull()
      now = T0 + ROOM_TOKEN_SECONDS * 1000
      expect(await hooks.authenticate(late.token)).toBeNull()
      expect(made.logs.join('\n')).not.toContain(token)
    })

    it('keeps the role check at each join and each write', async () => {
      const made = server()
      const hooks = roomHooks(db, () => T0, made.grants)
      const user = await hooks.authenticate((await roomToken(made, 'OctoCat')).token)
      expect(await hooks.authorize(user, 'team:KLN', 'join')).toBe(false)
      const grant = { subject: 'octocat', role: Role.TeamMember, tenant: 'KLN' }
      await made.store.grant(grant)
      expect(await hooks.authorize(user, 'team:KLN', 'join')).toBe(true)
      expect(await hooks.authorize(user, 'team:ENG', 'join')).toBe(false)
      await made.store.revoke(grant)
      expect(await hooks.authorize(user, 'team:KLN', 'write')).toBe(false)
      const mallory = await hooks.authenticate((await roomToken(made, 'mallory')).token)
      expect(await hooks.authorize(mallory, 'team:KLN', 'join')).toBe(false)
    })

    it('gives a token that no other route accepts', async () => {
      const made = server()
      const { token } = await roomToken(made, 'Joe')
      for (const [method, path] of [
        ['GET', '/operate'],
        ['GET', '/teams'],
        ['GET', '/export'],
        ['GET', '/benchdog/api/me'],
        ['POST', '/rooms/token'],
        ['POST', '/mcp'],
        ['GET', '/service/roles/Joe?app=lumberyard'],
      ] as const)
        expect([path, (await made.call(method, path, token)).status]).toEqual([path, 401])
      const cookie = `${SESSION_COOKIE}=${token}`
      expect((await made.call('GET', '/benchdog/api/me', undefined, { cookie })).status).toBe(401)
    })

    it('refuses a session, the service token and no token', async () => {
      const { call } = server()
      for (const bearer of [await sessionOf('Joe'), SERVICE_TOKEN, `s_${randomUUID()}`, undefined])
        expect((await call('POST', '/rooms/token', bearer)).status).toBe(401)
    })

    it('keeps only the SHA-256 of the token, and removes the tokens that ended', async () => {
      const made = server()
      const { token } = await roomToken(made, 'Joe')
      const rows = () => db.selectFrom('kiln_room_tokens').selectAll().execute()
      expect(JSON.stringify(await rows())).not.toContain(token)
      made.later(ROOM_TOKEN_SECONDS * 1000)
      vi.setSystemTime(T0 + ROOM_TOKEN_SECONDS * 1000)
      await roomToken(made, 'Joe')
      expect((await rows()).length).toBe(1)
      expect(await takeRoomToken(db, token, T0)).toBeNull()
    })

    it('does not open a room with the host token itself', async () => {
      const made = server()
      const hooks = roomHooks(db, () => T0, made.grants)
      expect(await hooks.authenticate(host.token('Joe'))).toBeNull()
    })
  })
})
