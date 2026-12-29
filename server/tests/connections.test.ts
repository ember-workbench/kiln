// The Connections settings: the Kiln server removes an install of the Kiln GitHub App with the
// JWT of the app, and deletes the grant of a user with the client ID and the client secret. The
// answers of GitHub are the examples of @octokit/openapi 24.0.0: no answer comes from memory.
import { generateKeyPairSync, createVerify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { createApp } from '../src/app.ts'
import { createRoomToken, createSession } from '../src/sessions.ts'
import { ENV, migratedDatabase, ORIGIN, serverDeps, T0, TOKEN, USER } from './support.ts'

const require = createRequire(import.meta.url)
const description = JSON.parse(
  readFileSync(require.resolve('@octokit/openapi/generated/api.github.com.json'), 'utf8'),
) as { components: { examples: Record<string, { value: Record<string, unknown> }> } }
const example = (name: string) => structuredClone(description.components.examples[name]!.value)

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const KEYS = {
  ...ENV,
  KILN_APP_ID: '6090073',
  KILN_PRIVATE_KEY: PEM,
  KILN_CLIENT_ID: 'Iv23liKiln',
  KILN_CLIENT_SECRET: 'kiln-client-secret',
}
const API = 'https://api.github.com'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const empty = (status: number) => new Response(null, { status })

/** GET /app/installations/{id}: the example, on the account `login` of `type`. */
const install = (id: number, login: string, type: 'User' | 'Organization') => {
  const raw = example('base-installation')
  return json({
    ...raw,
    id,
    target_type: type,
    account: { ...(raw['account'] as object), login, type },
  })
}

/** GET /user/memberships/orgs/{org}: the active admin example, with another role or state. */
const membership = (role = 'admin', state = 'active') =>
  json({
    ...example('org-membership-response-if-user-has-an-active-admin-membership-with-organization'),
    role,
    state,
  })

interface Call {
  method: string
  url: string
  authorization: string | null
  body: unknown
}

describe('the Connections routes', () => {
  let db: KilnDatabase

  beforeEach(async () => {
    db = (await migratedDatabase()).db
  }, 30_000)

  const setup = (answers: (Response | Error)[], env: Record<string, string> = KEYS) => {
    const { deps, logs } = serverDeps(db, answers, env)
    const calls: Call[] = []
    const fetch = deps.fetch
    deps.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
      calls.push({
        method: init.method ?? 'GET',
        url: String(input),
        authorization: new Headers(init.headers).get('authorization'),
        body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
      })
      return fetch(input, init)
    }) as typeof globalThis.fetch
    const app = createApp(deps)
    const call = async (
      method: 'GET' | 'POST',
      path: string,
      { login = USER.login as string | null, body = { token: TOKEN } as unknown } = {},
    ) => {
      const headers: Record<string, string> = { origin: ORIGIN, 'content-type': 'application/json' }
      if (login)
        headers.authorization = `Bearer ${(await createSession(db, { login, node_id: `U_${login}` }, T0)).session}`
      return app.request(path, {
        method,
        headers,
        ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
      })
    }
    return { call, calls, logs, app }
  }

  describe('GET /github/connections', () => {
    it('answers 401 with no session', async () => {
      const { call } = setup([])
      expect((await call('GET', '/github/connections', { login: null })).status).toBe(401)
    })

    it('says what the server can do: nothing with no key and no client secret', async () => {
      const { call } = setup([], ENV)
      const res = await call('GET', '/github/connections')
      expect(await res.json()).toEqual({ remove: false, disconnect: false })
    })

    it('reads a private key with \\n in the place of each new line, as a one-line variable', async () => {
      const { call } = setup([json(USER), install(7, USER.login, 'User'), empty(204)], {
        ...KEYS,
        KILN_PRIVATE_KEY: PEM.replace(/\n/g, '\\n'),
      })
      expect(await (await call('GET', '/github/connections')).json()).toEqual({
        remove: true,
        disconnect: true,
      })
      expect((await call('POST', '/github/installations/7/remove')).status).toBe(200)
    })

    it('has no remove when the private key is not a key, and says so in the log', async () => {
      const { call, logs } = setup([], { ...KEYS, KILN_PRIVATE_KEY: 'not a key' })
      expect(await (await call('GET', '/github/connections')).json()).toEqual({
        remove: false,
        disconnect: true,
      })
      expect(logs).toContain('KILN_PRIVATE_KEY is not a private key: Remove is off')
      expect(logs.join('\n')).not.toContain('not a key')
    })

    it('says that the server can remove and disconnect with the keys', async () => {
      const { call } = setup([])
      expect(await (await call('GET', '/github/connections')).json()).toEqual({
        remove: true,
        disconnect: true,
      })
    })
  })

  describe('POST /github/installations/:id/remove', () => {
    it('answers 401 with no session, and calls no GitHub', async () => {
      const { call, calls } = setup([])
      expect((await call('POST', '/github/installations/1/remove', { login: null })).status).toBe(
        401,
      )
      expect(calls).toEqual([])
    })

    it('answers 400 for an ID that is not a number', async () => {
      const { call } = setup([])
      expect((await call('POST', '/github/installations/1%2F..%2F2/remove')).status).toBe(400)
      expect((await call('POST', '/github/installations/-1/remove')).status).toBe(400)
    })

    it('answers 400 with no GitHub token in the body', async () => {
      const { call } = setup([])
      expect((await call('POST', '/github/installations/1/remove', { body: {} })).status).toBe(400)
    })

    it('answers 503 when the server has no private key of the app, and calls no GitHub', async () => {
      const { call, calls } = setup([], ENV)
      const res = await call('POST', '/github/installations/1/remove')
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({
        error: 'The Kiln server has no private key of the Kiln GitHub App',
      })
      expect(calls).toEqual([])
    })

    it('removes an install on the account of the user, with the JWT of the app', async () => {
      const { call, calls, logs } = setup([json(USER), install(7, USER.login, 'User'), empty(204)])
      const res = await call('POST', '/github/installations/7/remove')
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ removed: 7 })
      expect(calls.map(c => `${c.method} ${c.url}`)).toEqual([
        `GET ${API}/user`,
        `GET ${API}/app/installations/7`,
        `DELETE ${API}/app/installations/7`,
      ])
      expect(calls[0]!.authorization).toBe(`Bearer ${TOKEN}`)
      // The JWT of the app: RS256, signed with the private key, issued by the app ID.
      const jwt = calls[1]!.authorization!.replace(/^Bearer /, '')
      const [head, claims, signature] = jwt.split('.')
      expect(JSON.parse(Buffer.from(head!, 'base64url').toString())).toEqual({
        alg: 'RS256',
        typ: 'JWT',
      })
      const { iss, iat, exp } = JSON.parse(Buffer.from(claims!, 'base64url').toString())
      expect(iss).toBe('6090073')
      expect(exp - iat).toBeLessThanOrEqual(600)
      expect(
        createVerify('RSA-SHA256')
          .update(`${head}.${claims}`)
          .verify(publicKey, signature!, 'base64url'),
      ).toBe(true)
      expect(calls[2]!.authorization).toBe(calls[1]!.authorization)
      expect(logs.join('\n')).toContain(`connection 7 removed by ${USER.login}`)
    })

    it('answers 403 when the token is of another user than the session, and removes nothing', async () => {
      const { call, calls } = setup([json({ ...USER, login: 'mallory' })])
      const res = await call('POST', '/github/installations/7/remove')
      expect(res.status).toBe(403)
      expect(calls.map(c => c.method)).toEqual(['GET'])
    })

    // A 403 that names the owner would let a user list who installed Kiln: one answer, 404.
    it('answers 404 for an install on the account of another user, and names nobody', async () => {
      const { call, calls } = setup([json(USER), install(7, 'mallory', 'User')])
      const res = await call('POST', '/github/installations/7/remove')
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'Kiln has no such connection' })
      expect(calls.some(c => c.method === 'DELETE')).toBe(false)
    })

    it('removes an install on an organization for an active admin', async () => {
      const { call, calls } = setup([
        json(USER),
        install(8, 'github', 'Organization'),
        membership(),
        empty(204),
      ])
      expect((await call('POST', '/github/installations/8/remove')).status).toBe(200)
      expect(calls.map(c => `${c.method} ${c.url}`)).toEqual([
        `GET ${API}/user`,
        `GET ${API}/app/installations/8`,
        `GET ${API}/user/memberships/orgs/github`,
        `DELETE ${API}/app/installations/8`,
      ])
      // The membership is read with the token of the user, not with the JWT of the app.
      expect(calls[2]!.authorization).toBe(`Bearer ${TOKEN}`)
    })

    for (const [what, answer] of [
      ['a member', membership('member')],
      ['a pending admin', membership('admin', 'pending')],
      ['a user with no membership', json({ message: 'Not Found' }, 404)],
    ] as const)
      it(`answers 404 to ${what} of the organization, and names nobody`, async () => {
        const { call, calls } = setup([json(USER), install(8, 'github', 'Organization'), answer])
        const res = await call('POST', '/github/installations/8/remove')
        expect(res.status).toBe(404)
        expect(await res.json()).toEqual({ error: 'Kiln has no such connection' })
        expect(calls.some(c => c.method === 'DELETE')).toBe(false)
      })

    it('answers 404 when the app has no such install', async () => {
      const { call } = setup([json(USER), json({ message: 'Not Found' }, 404)])
      expect((await call('POST', '/github/installations/9/remove')).status).toBe(404)
    })

    it('answers 502 when GitHub does not give the install', async () => {
      const { call } = setup([json(USER), empty(500)])
      const res = await call('POST', '/github/installations/7/remove')
      expect([res.status, await res.json()]).toEqual([502, { error: 'GitHub answered 500' }])
    })

    it('answers 404 for an install on an enterprise, which has no login', async () => {
      const { call, calls } = setup([
        json(USER),
        json({ ...example('base-installation'), target_type: 'Enterprise', account: { id: 1 } }),
      ])
      expect((await call('POST', '/github/installations/7/remove')).status).toBe(404)
      expect(calls.map(c => c.method)).toEqual(['GET', 'GET'])
    })

    it('answers 502 when GitHub does not delete the install', async () => {
      const { call } = setup([json(USER), install(7, USER.login, 'User'), json({}, 500)])
      expect((await call('POST', '/github/installations/7/remove')).status).toBe(502)
    })

    it('answers 429 after 10 writes of one user in an hour', async () => {
      const answers: Response[] = []
      for (let i = 0; i < 10; i++) answers.push(json(USER), json({ message: 'Not Found' }, 404))
      const { call, calls } = setup(answers)
      for (let i = 0; i < 10; i++)
        expect((await call('POST', '/github/installations/9/remove')).status).toBe(404)
      const res = await call('POST', '/github/installations/9/remove')
      expect(res.status).toBe(429)
      expect(calls).toHaveLength(20)
    })
  })

  describe('POST /github/disconnect', () => {
    it('answers 401 with no session', async () => {
      const { call } = setup([])
      expect((await call('POST', '/github/disconnect', { login: null })).status).toBe(401)
    })

    it('answers 503 with no client secret', async () => {
      const { call } = setup([], { ...KEYS, KILN_CLIENT_SECRET: '' })
      expect((await call('POST', '/github/disconnect')).status).toBe(503)
    })

    it('deletes the grant with the client ID and secret, then ends the sessions of the user', async () => {
      const { call, calls } = setup([json(USER), empty(204)])
      await createRoomToken(db, { id: USER.login, nodeId: USER.node_id }, T0)
      const res = await call('POST', '/github/disconnect')
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ disconnected: true })
      expect(calls.map(c => `${c.method} ${c.url}`)).toEqual([
        `GET ${API}/user`,
        `DELETE ${API}/applications/Iv23liKiln/grant`,
      ])
      expect(calls[1]!.authorization).toBe(
        `Basic ${Buffer.from('Iv23liKiln:kiln-client-secret').toString('base64')}`,
      )
      expect(calls[1]!.body).toEqual({ access_token: TOKEN })
      expect(
        await db.selectFrom('kiln_sessions').selectAll().where('login', '=', USER.login).execute(),
      ).toEqual([])
      expect(await db.selectFrom('kiln_room_tokens').selectAll().execute()).toEqual([])
    })

    it('answers 403 when the token is of another user, and deletes no grant', async () => {
      const { call, calls } = setup([json({ ...USER, login: 'mallory' })])
      expect((await call('POST', '/github/disconnect')).status).toBe(403)
      expect(calls).toHaveLength(1)
    })
  })

  it('writes no token, no secret and no key in the log', async () => {
    const { call, logs } = setup([
      json(USER),
      install(7, USER.login, 'User'),
      empty(204),
      json(USER),
      empty(204),
    ])
    await call('POST', '/github/installations/7/remove')
    await call('POST', '/github/disconnect')
    const log = logs.join('\n')
    for (const secret of [TOKEN, 'kiln-client-secret', 'PRIVATE KEY', 'eyJ'])
      expect(log).not.toContain(secret)
  })
})
