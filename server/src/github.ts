// The GitHub user of a token: REST GET /user.
// https://docs.github.com/rest/users/users#get-the-authenticated-user
// (@octokit/openapi 24.0.0, users/get-authenticated: 200, 304, 401, 403).
// The app of a token: REST POST /applications/{client_id}/token.
// https://docs.github.com/rest/apps/oauth-applications#check-a-token
// (@octokit/openapi 24.0.0, apps/check-token: 200, 404, 422).
import { HTTPException } from 'hono/http-exception'
import { defineValue, one, readValue, text, type Read, type ValueClass } from '@kiln/github'
import type { ServerDeps } from './app.ts'

export interface GitHubUser {
  login: string
  node_id: string
}

const GitHubUserValue = defineValue<GitHubUser>('github-user', { login: text(), node_id: text() })

/** The part of the answer of `apps/check-token` that Kiln reads. */
interface AppTokenWire {
  app: { client_id: string }
}
const AppTokenValue = defineValue<AppTokenWire>('github-app-token', {
  app: one(defineValue<AppTokenWire['app']>('github-app-token-app', { client_id: text() })),
})

/** The value of an answer. @throws HTTPException 502 when Kiln cannot read it. */
async function answerOf<W>(value: ValueClass<W>, res: Response): Promise<Read<W>> {
  try {
    return readValue(value, await res.json()).value
  } catch {
    throw new HTTPException(502, { message: 'The server cannot read the answer of GitHub' })
  }
}

/** @throws HTTPException 401 when GitHub refuses the token, 502 when GitHub fails. */
export async function githubUser(
  fetch: typeof globalThis.fetch,
  apiUrl: string,
  token: string,
): Promise<GitHubUser> {
  let res: Response
  try {
    res = await fetch(`${apiUrl.replace(/\/$/, '')}/user`, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
      },
    })
  } catch {
    throw new HTTPException(502, { message: 'The server cannot reach GitHub' })
  }
  if (res.status === 401) throw new HTTPException(401, { message: 'GitHub refused the token' })
  if (!res.ok) throw new HTTPException(502, { message: `GitHub answered ${res.status}` })
  return answerOf(GitHubUserValue, res)
}

/**
 * The client ID and the client secret of the Kiln GitHub App, or null when one has no value. The
 * log then names the two settings after `where`. The start of the server calls it one time.
 */
export function appCredentials({ env, log }: Pick<ServerDeps, 'env' | 'log'>, where: string) {
  const { KILN_CLIENT_ID: clientId, KILN_CLIENT_SECRET: secret } = env
  if (clientId && secret) return { clientId, secret }
  log(`${where}: set KILN_CLIENT_ID and KILN_CLIENT_SECRET`)
  return null
}

/**
 * Checks with GitHub that a token is of the Kiln GitHub App (KILN_CLIENT_ID and
 * KILN_CLIENT_SECRET, basic auth). With no value for one of the two, there is no check.
 * @throws HTTPException 401 when the token is not of the app, 502 when GitHub fails.
 */
export async function checkTokenApp(
  { env, fetch, log }: Pick<ServerDeps, 'env' | 'fetch' | 'log'>,
  token: string,
): Promise<void> {
  const credentials = appCredentials({ env, log }, 'POST /session')
  if (!credentials) return
  const { clientId, secret } = credentials
  const api = env.KILN_GITHUB_API_URL.replace(/\/$/, '')
  const res = await fetch(`${api}/applications/${encodeURIComponent(clientId)}/token`, {
    method: 'POST',
    headers: {
      authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}`,
      accept: 'application/vnd.github+json',
      'content-type': 'application/json',
      'x-github-api-version': '2022-11-28',
    },
    body: JSON.stringify({ access_token: token }),
  }).catch(() => {
    throw new HTTPException(502, { message: 'The server cannot reach GitHub' })
  })
  if (res.status === 404) throw new HTTPException(401, { message: 'GitHub refused the token' })
  if (!res.ok) throw new HTTPException(502, { message: `GitHub answered ${res.status}` })
  const { app } = await answerOf(AppTokenValue, res)
  if (app.client_id !== clientId)
    throw new HTTPException(401, { message: 'GitHub refused the token' })
}
