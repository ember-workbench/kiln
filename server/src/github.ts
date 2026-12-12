// The GitHub user of a token: REST GET /user.
// https://docs.github.com/rest/users/users#get-the-authenticated-user
// (@octokit/openapi 24.0.0, users/get-authenticated: 200, 304, 401, 403).
import { HTTPException } from 'hono/http-exception'
import { defineValue, readValue, text } from '@kiln/github'

export interface GitHubUser {
  login: string
  node_id: string
}

const GitHubUserValue = defineValue<GitHubUser>('github-user', { login: text(), node_id: text() })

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
  try {
    return readValue(GitHubUserValue, await res.json()).value
  } catch {
    throw new HTTPException(502, { message: 'The server cannot read the answer of GitHub' })
  }
}
