// The sign-in of the Benchdog dashboard (plan docs/plans/benchdog-iam.md, D5): the web flow of
// the Kiln GitHub App. GET /benchdog/login sends the browser to GitHub with a `state`, and
// GET /benchdog/callback checks the state, exchanges the code, makes a Kiln session and sets the
// session cookie. The answers of GitHub are those of the worker tests and answers/user.json.
// https://docs.github.com/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
import { beforeEach, describe, expect, it } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { SESSION_COOKIE } from '../src/access.ts'
import { createApp } from '../src/app.ts'
import { createSession, findSession } from '../src/sessions.ts'
import { ENV, json, migratedDatabase, serverDeps, T0, TOKEN, USER } from './support.ts'

const PUBLIC = 'https://kiln-api.ember-workbench.dev'
const CLIENT_SECRET = 'cs_0123456789abcdef0123456789abcdef01234567'
const CODE = '6f1c2a9b8e7d'
const SOURCE = {
  ...ENV,
  KILN_PUBLIC_URL: PUBLIC,
  KILN_CLIENT_ID: 'Iv23liKilnClient',
  KILN_CLIENT_SECRET: CLIENT_SECRET,
}
const TOKENS = {
  access_token: TOKEN,
  expires_in: 28800,
  refresh_token: 'ghr_1B4a2e77838347a7E420ce178F2E7c6912E169246c34E1ccbF66C46812d16D5B1A9Dc86A1498',
  refresh_token_expires_in: 15811200,
  scope: '',
  token_type: 'bearer',
}

/** The cookies of a `set-cookie` list, by name. */
function cookiesOf(res: Response): Record<string, string> {
  return Object.fromEntries(
    res.headers.getSetCookie().map(line => [line.slice(0, line.indexOf('=')), line]),
  )
}

describe('the sign-in of the Benchdog dashboard', () => {
  let db: KilnDatabase
  beforeEach(async () => {
    db = (await migratedDatabase()).db
  }, 30_000)

  it('names the session cookie with the prefix __Host-, so a sibling host cannot set it', () => {
    expect(SESSION_COOKIE).toBe('__Host-kiln_benchdog')
  })

  it('reads no session cookie on a Kiln route: only the bearer header signs in there', async () => {
    const { app } = server()
    const { session } = await createSession(db, { login: 'joe', node_id: 'U_joe' }, T0)
    const res = await app.fetch(
      new Request(`${PUBLIC}/operate`, { headers: { cookie: `${SESSION_COOKIE}=${session}` } }),
    )
    expect(res.status).toBe(401)
  })

  function server(answers: (Response | Error)[] = [], source: Record<string, string> = SOURCE) {
    const made = serverDeps(db, answers, source)
    const app = createApp(made.deps)
    const get = (path: string, cookie?: string) =>
      app.fetch(new Request(`${PUBLIC}${path}`, { headers: cookie ? { cookie } : {} }))
    return { app, get, ...made }
  }

  /** GET /benchdog/login: the state of the redirect and its cookie. */
  async function login(get: (path: string) => Response | Promise<Response>) {
    const res = await get('/benchdog/login')
    const location = new URL(res.headers.get('location')!)
    const stateCookie = cookiesOf(res)['__Host-kiln_benchdog_state']!
    return { res, location, state: location.searchParams.get('state')!, stateCookie }
  }

  it('sends the browser to GitHub with the client ID, the callback and a new state', async () => {
    const { get } = server()
    const first = await login(get)
    expect(first.res.status).toBe(302)
    expect(`${first.location.origin}${first.location.pathname}`).toBe(
      'https://github.com/login/oauth/authorize',
    )
    expect(first.location.searchParams.get('client_id')).toBe('Iv23liKilnClient')
    expect(first.location.searchParams.get('redirect_uri')).toBe(`${PUBLIC}/benchdog/callback`)
    expect(first.state).toMatch(/^[\w-]{43}$/)
    expect(first.stateCookie).toBe(
      `__Host-kiln_benchdog_state=${first.state}; Max-Age=600; Path=/; HttpOnly; Secure; SameSite=Lax`,
    )
    expect((await login(get)).state).not.toBe(first.state)
  })

  it('answers 400 to a callback with a bad state, no state or no state cookie, and calls no GitHub', async () => {
    const { get, sent } = server()
    const { state } = await login(get)
    const cookie = `__Host-kiln_benchdog_state=${state}`
    for (const [path, header] of [
      [`/benchdog/callback?code=${CODE}&state=${state}x`, cookie],
      [`/benchdog/callback?code=${CODE}`, cookie],
      [`/benchdog/callback?code=${CODE}&state=${state}`, undefined],
      [`/benchdog/callback?code=${CODE}&state=`, '__Host-kiln_benchdog_state='],
    ] as const) {
      const res = await get(path, header)
      expect([path, res.status]).toEqual([path, 400])
      expect(await res.json()).toEqual({
        error: 'The state of the sign-in is wrong. Sign in again.',
      })
    }
    expect(sent).toEqual([])
  })

  it('exchanges a good code, makes a Kiln session and sets the session cookie', async () => {
    const { get, sent, logs } = server([json(TOKENS), json(USER)])
    const { state } = await login(get)
    const res = await get(
      `/benchdog/callback?code=${CODE}&state=${state}`,
      `__Host-kiln_benchdog_state=${state}`,
    )
    expect([res.status, res.headers.get('location')]).toEqual([302, '/benchdog/'])
    const cookies = cookiesOf(res)
    const session = /^__Host-kiln_benchdog=(s_[\w-]+);/.exec(cookies[SESSION_COOKIE]!)![1]!
    expect(cookies[SESSION_COOKIE]).toBe(
      `${SESSION_COOKIE}=${session}; Max-Age=86400; Path=/; HttpOnly; Secure; SameSite=Lax`,
    )
    expect(cookies['__Host-kiln_benchdog_state']).toMatch(
      /^__Host-kiln_benchdog_state=; Max-Age=0; Path=\/;/,
    )
    expect(await findSession(db, session, T0)).toMatchObject({ id: USER.login })
    expect(sent.map(s => s.url)).toEqual([
      'https://github.com/login/oauth/access_token',
      'https://api.github.com/user',
    ])
    expect(sent[0]!.headers['accept']).toBe('application/json')
    // No code, token, secret or session in a log line.
    const log = logs.join('\n')
    for (const secret of [CODE, TOKEN, CLIENT_SECRET, session, state])
      expect(log).not.toContain(secret)
    expect(logs).toContain(`GET /benchdog/callback 302 0ms`)
  })

  it('answers 400 when GitHub refuses the code, with no code or secret in the answer', async () => {
    const refused = json({
      error: 'bad_verification_code',
      error_description: 'The code passed is incorrect or expired.',
    })
    const { get, logs } = server([refused])
    const { state } = await login(get)
    const res = await get(
      `/benchdog/callback?code=${CODE}&state=${state}`,
      `__Host-kiln_benchdog_state=${state}`,
    )
    expect(res.status).toBe(400)
    const body = await res.text()
    const reason = 'GitHub refused the code. Sign in again.'
    expect(JSON.parse(body)).toEqual({ error: reason, title: reason })
    for (const secret of [CODE, CLIENT_SECRET]) {
      expect(body).not.toContain(secret)
      expect(logs.join('\n')).not.toContain(secret)
    }
    expect(res.headers.getSetCookie().some(line => line.startsWith(`${SESSION_COOKIE}=s_`))).toBe(
      false,
    )
  })

  it('answers 503 with no client ID, client secret or public URL', async () => {
    for (const key of ['KILN_CLIENT_ID', 'KILN_CLIENT_SECRET', 'KILN_PUBLIC_URL'] as const) {
      const { [key]: _, ...source } = SOURCE
      const res = await server([], source).get('/benchdog/login')
      expect([key, res.status]).toEqual([key, 503])
    }
  })

  it('refuses a sign-out by cookie with no origin of the server (CSRF)', async () => {
    const { app } = server()
    const { session } = await createSession(db, USER, T0)
    for (const origin of [undefined, 'https://evil.ember-workbench.dev']) {
      const res = await app.fetch(
        new Request(`${PUBLIC}/benchdog/logout`, {
          method: 'POST',
          headers: { cookie: `${SESSION_COOKIE}=${session}`, ...(origin ? { origin } : {}) },
        }),
      )
      expect([origin, res.status]).toEqual([origin, 403])
    }
    expect(await findSession(db, session, T0)).not.toBeNull()
  })

  it('signs out: POST /benchdog/logout ends the session and clears the cookie', async () => {
    const { get, app } = server([json(TOKENS), json(USER)])
    const { state } = await login(get)
    const signed = await get(
      `/benchdog/callback?code=${CODE}&state=${state}`,
      `__Host-kiln_benchdog_state=${state}`,
    )
    const session = /^__Host-kiln_benchdog=(s_[\w-]+);/.exec(
      cookiesOf(signed)[SESSION_COOKIE]!,
    )![1]!
    const res = await app.fetch(
      new Request(`${PUBLIC}/benchdog/logout`, {
        method: 'POST',
        headers: { cookie: `${SESSION_COOKIE}=${session}`, origin: PUBLIC },
      }),
    )
    expect([res.status, res.headers.get('location')]).toEqual([303, '/benchdog/'])
    expect(cookiesOf(res)[SESSION_COOKIE]).toMatch(/^__Host-kiln_benchdog=; Max-Age=0; Path=\/;/)
    expect(await findSession(db, session, T0)).toBeNull()
  })
})
