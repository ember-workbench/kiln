// The sign-in of the Benchdog dashboard (plan docs/plans/benchdog-iam.md, D5): the web flow of
// the Kiln GitHub App, as the GitHub page describes it:
// https://docs.github.com/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
//
// - GET /benchdog/login sends the browser to GitHub with a random `state`, and keeps the state
//   in the HttpOnly cookie `__Host-kiln_benchdog_state` for 10 minutes.
// - GET /benchdog/callback checks the state against the cookie in constant time (400 when it is
//   wrong), exchanges the code (POST /login/oauth/access_token with Accept: application/json, as
//   the worker does), reads GET /user, makes a Kiln session, and sets the session cookie:
//   `__Host-kiln_benchdog`, HttpOnly, Secure, SameSite=Lax, Path=/ and no Domain. The prefix
//   `__Host-` stops a sibling host on `*.ember-workbench.dev` from setting it. Only the routes
//   under /benchdog read it. The server keeps no GitHub token.
// - POST /benchdog/logout ends the session and clears the cookie.
//
// No code, token, state, session or secret goes into a log line or an answer.
import { randomBytes } from 'node:crypto'
import type { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { SESSION_COOKIE, cookieSession, tokenMatches } from './access.ts'
import type { ServerDeps } from './app.ts'
import { githubUser } from './github.ts'
import { createSession, endSession, SESSION_SECONDS } from './sessions.ts'

export const AUTHORIZE_URL = 'https://github.com/login/oauth/authorize'
export const OAUTH_TOKEN_URL = 'https://github.com/login/oauth/access_token'

/** The cookie of the state of a sign-in. The prefix `__Host-` needs Path=/, Secure and no Domain. */
const STATE_COOKIE = '__Host-kiln_benchdog_state'
const STATE_SECONDS = 600
const COOKIE = { path: '/', httpOnly: true, secure: true, sameSite: 'Lax' } as const

const BAD_STATE = 'The state of the sign-in is wrong. Sign in again.'

export function signInRoutes(app: Hono, deps: ServerDeps): void {
  const config = () => {
    const { KILN_CLIENT_ID: clientId, KILN_CLIENT_SECRET: secret, KILN_PUBLIC_URL: url } = deps.env
    if (!clientId || !secret || !url)
      throw new HTTPException(503, {
        message: 'Set KILN_CLIENT_ID, KILN_CLIENT_SECRET and KILN_PUBLIC_URL on the server first',
      })
    return { clientId, secret, callback: `${new URL(url).origin}/benchdog/callback` }
  }

  app.get('/benchdog/login', c => {
    const { clientId, callback } = config()
    const state = randomBytes(32).toString('base64url')
    setCookie(c, STATE_COOKIE, state, { ...COOKIE, maxAge: STATE_SECONDS })
    const url = new URL(AUTHORIZE_URL)
    url.searchParams.set('client_id', clientId)
    url.searchParams.set('redirect_uri', callback)
    url.searchParams.set('state', state)
    url.searchParams.set('allow_signup', 'false')
    return c.redirect(url.toString(), 302)
  })

  app.get('/benchdog/callback', async c => {
    const { clientId, secret, callback } = config()
    const state = c.req.query('state') ?? ''
    const expected = getCookie(c, STATE_COOKIE) ?? ''
    const code = c.req.query('code') ?? ''
    if (expected === '' || !tokenMatches(state, expected) || code === '')
      return c.json({ error: BAD_STATE }, 400)
    deleteCookie(c, STATE_COOKIE, COOKIE)
    const token = await exchange(deps.fetch, { clientId, secret, code, callback })
    const user = await githubUser(deps.fetch, deps.env.KILN_GITHUB_API_URL, token)
    const { session } = await createSession(deps.db, user, deps.now())
    setCookie(c, SESSION_COOKIE, session, { ...COOKIE, maxAge: SESSION_SECONDS })
    return c.redirect('/benchdog/', 302)
  })

  app.post('/benchdog/logout', async c => {
    const session = cookieSession(c.req.raw)
    if (session) await endSession(deps.db, session)
    deleteCookie(c, SESSION_COOKIE, COOKIE)
    return c.redirect('/benchdog/', 303)
  })
}

/** The user access token for a code. GitHub answers a refusal with HTTP 200 and `error`. */
async function exchange(
  fetch: typeof globalThis.fetch,
  options: { clientId: string; secret: string; code: string; callback: string },
): Promise<string> {
  let res: Response
  try {
    res = await fetch(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: options.clientId,
        client_secret: options.secret,
        code: options.code,
        redirect_uri: options.callback,
      }),
    })
  } catch {
    throw new HTTPException(502, { message: 'The server cannot reach GitHub' })
  }
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (data === null || !res.ok)
    throw new HTTPException(502, { message: `GitHub answered ${res.status}` })
  if (typeof data['access_token'] !== 'string' || data['access_token'] === '')
    throw new HTTPException(400, { message: 'GitHub refused the code. Sign in again.' })
  return data['access_token']
}
