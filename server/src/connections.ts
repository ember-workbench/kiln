// The Connections settings of the app: the Kiln server removes an install of the Kiln GitHub App,
// or deletes the grant of the user. The browser never has the private key or the client secret.
//
// Each write needs a Kiln session and the GitHub token of the same user in the body. GitHub, not
// a Kiln grant, decides who may remove an install: the user of a personal account, or an active
// admin of an organization. So these routes do not call `need` of Benchdog Authz: a user with no
// Kiln team still manages the installs of the user's own accounts.
//
// The REST calls (@octokit/openapi 24.0.0):
// - GET /user: https://docs.github.com/rest/users/users#get-the-authenticated-user
// - GET /app/installations/{installation_id} (JWT):
//   https://docs.github.com/rest/apps/apps#get-an-installation-for-the-authenticated-app
// - DELETE /app/installations/{installation_id} (JWT, 204):
//   https://docs.github.com/rest/apps/apps#delete-an-installation-for-the-authenticated-app
// - GET /user/memberships/orgs/{org} (user token, `role` and `state`):
//   https://docs.github.com/rest/orgs/members#get-an-organization-membership-for-the-authenticated-user
// - DELETE /applications/{client_id}/grant (basic auth, `access_token` in the body, 204):
//   https://docs.github.com/rest/apps/oauth-applications#delete-an-app-authorization
import { createPrivateKey, createSign } from 'node:crypto'
import type { Hono, MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { defineValue, one, orMissing, readValue, text } from '@kiln/github'
import type { ServerDeps } from './app.ts'
import { githubUser } from './github.ts'

/** The paths of the routes. `@kiln/host` has the same paths for the app. */
export const CONNECTIONS_PATH = '/github/connections'
export const DISCONNECT_PATH = '/github/disconnect'

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

/**
 * The RS256 JWT of the app: from 60 s ago (for clock drift) to 9 min from now (GitHub permits 10).
 * The same JWT as `appJwt` of the auth worker (worker/src/app.ts).
 * https://docs.github.com/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-json-web-token-jwt-for-a-github-app
 */
export function appJwt(appId: string, privateKey: string, nowMs: number): string {
  const t = Math.floor(nowMs / 1000)
  const data = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iat: t - 60, exp: t + 540, iss: appId })}`
  return `${data}.${createSign('RSA-SHA256').update(data).sign(privateKey, 'base64url')}`
}

/**
 * The private key of the app, or undefined. A one-line variable can hold `\n` in the place of each
 * new line, as the auth worker reads it (worker/src/config.ts). A value that is not a private key
 * turns Remove off, and the log says so with no part of the value.
 */
function keyOf(raw: string | undefined, log: (line: string) => void): string | undefined {
  if (!raw) return undefined
  const key = raw.replace(/\\n/g, '\n')
  try {
    createPrivateKey(key)
    return key
  } catch {
    log('KILN_PRIVATE_KEY is not a private key: Remove is off')
    return undefined
  }
}

const TokenBodyValue = defineValue<{ token: string }>('connections-body', { token: text() })

const InstallationValue = defineValue<{
  target_type: string
  account: { login?: string }
}>('app-installation', {
  target_type: text(),
  account: one(
    defineValue<{ login?: string }>('app-installation-account', { login: orMissing(text()) }),
  ),
})

const MembershipValue = defineValue<{ role: string; state: string }>('org-membership', {
  role: text(),
  state: text(),
})

/** The writes of one user in one window. More get 429. */
export const WRITE_LIMIT = { count: 10, windowMs: 60 * 60_000 }

/** An install ID: a positive integer of GitHub. */
const INSTALLATION_ID = /^[1-9][0-9]{0,15}$/

export function connectionRoutes(
  app: Hono,
  deps: ServerDeps,
  { loginOf }: { loginOf: (header: string | undefined) => Promise<string | null> },
): void {
  const api = deps.env.KILN_GITHUB_API_URL.replace(/\/$/, '')
  const appId = deps.env.KILN_APP_ID
  const privateKey = keyOf(deps.env.KILN_PRIVATE_KEY, deps.log)
  const clientId = deps.env.KILN_CLIENT_ID
  const clientSecret = deps.env.KILN_CLIENT_SECRET
  const canRemove = Boolean(appId && privateKey)
  const canDisconnect = Boolean(clientId && clientSecret)

  /**
   * The writes of each user in the window, in the memory of this instance. A server of your own
   * has one instance. On Vercel each instance counts on its own, so the limit is per instance.
   */
  const writes = new Map<string, number[]>()
  const limited = (login: string): boolean => {
    const now = deps.now()
    const recent = (writes.get(login) ?? []).filter(at => now - at < WRITE_LIMIT.windowMs)
    if (recent.length >= WRITE_LIMIT.count) {
      writes.set(login, recent)
      return true
    }
    recent.push(now)
    writes.set(login, recent)
    // Forget the users with no write in the window, so the map stays small.
    if (writes.size > 1000)
      for (const [key, times] of writes)
        if (times.every(at => now - at >= WRITE_LIMIT.windowMs)) writes.delete(key)
    return false
  }

  const github = async (path: string, init: RequestInit): Promise<Response> => {
    try {
      return await deps.fetch(`${api}${path}`, {
        ...init,
        headers: {
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          ...init.headers,
        },
      })
    } catch {
      throw new HTTPException(502, { message: 'The server cannot reach GitHub' })
    }
  }

  const readJson = async <W>(res: Response, cls: Parameters<typeof readValue<W>>[0]) => {
    try {
      return readValue(cls, await res.json()).value
    } catch {
      throw new HTTPException(502, { message: 'The server cannot read the answer of GitHub' })
    }
  }

  /** The session of each write, from its guard to its handler. */
  const sessions = new WeakMap<object, string>()
  const signedIn: MiddlewareHandler = async (c, next) => {
    const login = await loginOf(c.req.header('authorization'))
    if (login === null) throw new HTTPException(401, { message: 'Sign in first' })
    sessions.set(c, login)
    await next()
  }
  // A body is `{ "token": "…" }`: a GitHub token has 255 characters or less.
  const limit = bodyLimit({
    maxSize: 4 * 1024,
    onError: c => c.json({ error: 'The body is 4 KB or less' }, 413),
  })

  /**
   * The user of the write: the session, and the GitHub token of the same user. A token of another
   * user gets 403, so a stolen session cannot use the token of somebody else.
   */
  const userOf = async (c: Parameters<MiddlewareHandler>[0]) => {
    const login = sessions.get(c)
    if (login === undefined) throw new HTTPException(401, { message: 'Sign in first' })
    let token: string
    try {
      token = readValue(TokenBodyValue, await c.req.json()).value.token
    } catch {
      throw new HTTPException(400, { message: 'Send { "token": "<the GitHub token of the app>" }' })
    }
    if (token.trim() === '') throw new HTTPException(400, { message: 'Send the GitHub token' })
    return { login, token }
  }

  const checkToken = async (login: string, token: string) => {
    if (limited(login))
      throw new HTTPException(429, { message: 'Too many changes. Try again in one hour.' })
    const user = await githubUser(deps.fetch, deps.env.KILN_GITHUB_API_URL, token)
    if (user.login.toLowerCase() !== login.toLowerCase())
      throw new HTTPException(403, {
        message: 'The GitHub token is not of the user of the session',
      })
  }

  /**
   * GitHub decides who may remove the install `id`: the user of a personal account, or an active
   * admin of an organization. Each other case is a 404.
   */
  const checkOwner = async (
    id: string,
    jwt: { authorization: string },
    login: string,
    token: string,
  ) => {
    // One answer for an install that is not there and an install that is not of the user, so the
    // answer names no owner, and a user cannot list who installed Kiln.
    const none = () => new HTTPException(404, { message: 'Kiln has no such connection' })
    const found = await github(`/app/installations/${id}`, { headers: jwt })
    if (found.status === 404) throw none()
    if (!found.ok) throw new HTTPException(502, { message: `GitHub answered ${found.status}` })
    const installation = await readJson(found, InstallationValue)
    const owner = installation.account.login
    // An install on an enterprise has no login: Kiln does not remove it.
    if (owner === undefined) throw none()
    const allowed =
      installation.target_type === 'User'
        ? owner.toLowerCase() === login.toLowerCase()
        : await isAdmin(owner, token)
    if (!allowed) throw none()
  }

  /** True when the user of the token is an active admin of the organization, as GitHub says. */
  const isAdmin = async (org: string, token: string) => {
    const res = await github(`/user/memberships/orgs/${encodeURIComponent(org)}`, {
      headers: { authorization: `Bearer ${token}` },
    })
    const member = res.ok ? await readJson(res, MembershipValue) : null
    return member?.role === 'admin' && member.state === 'active'
  }

  app.get(CONNECTIONS_PATH, signedIn, c => c.json({ remove: canRemove, disconnect: canDisconnect }))

  app.post('/github/installations/:id/remove', signedIn, limit, async c => {
    const id = c.req.param('id')
    if (!INSTALLATION_ID.test(id))
      throw new HTTPException(400, { message: 'The ID of a connection is a number' })
    const { login, token } = await userOf(c)
    if (!canRemove)
      throw new HTTPException(503, {
        message: 'The Kiln server has no private key of the Kiln GitHub App',
      })
    await checkToken(login, token)

    const jwt = { authorization: `Bearer ${appJwt(appId!, privateKey!, deps.now())}` }
    await checkOwner(id, jwt, login, token)

    const deleted = await github(`/app/installations/${id}`, { method: 'DELETE', headers: jwt })
    if (deleted.status !== 204)
      throw new HTTPException(502, { message: `GitHub answered ${deleted.status}` })
    deps.log(`connection ${id} removed by ${login}`)
    return c.json({ removed: Number(id) })
  })

  app.post(DISCONNECT_PATH, signedIn, limit, async c => {
    const { login, token } = await userOf(c)
    if (!canDisconnect)
      throw new HTTPException(503, {
        message: 'The Kiln server has no client secret of the Kiln GitHub App',
      })
    await checkToken(login, token)
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')
    const res = await github(`/applications/${encodeURIComponent(clientId!)}/grant`, {
      method: 'DELETE',
      headers: { authorization: `Basic ${basic}`, 'content-type': 'application/json' },
      body: JSON.stringify({ access_token: token }),
    })
    if (res.status !== 204)
      throw new HTTPException(502, { message: `GitHub answered ${res.status}` })
    // The grant is gone, so each Kiln session and each room token of the user ends too.
    await deps.db.deleteFrom('kiln_sessions').where('login', '=', login).execute()
    await deps.db.deleteFrom('kiln_room_tokens').where('login', '=', login).execute()
    deps.log(`kiln disconnected by ${login}`)
    return c.json({ disconnected: true })
  })
}
