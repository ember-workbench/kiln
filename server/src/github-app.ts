// The installation token of the Kiln GitHub App on the GitHub org, for the role lookups of
// `org-roles.ts` (ADR "Kiln takes roles from GitHub org teams"). The token has the organization
// permission Members: read only. It never goes into a log, an error or an answer.
//
// - The JWT of the app (RS256, `iss` = the App ID, 10 minutes or less):
//   https://docs.github.com/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-json-web-token-jwt-for-a-github-app
// - GET /orgs/{org}/installation gives the installation `id`:
//   https://docs.github.com/rest/apps/apps#get-an-organization-installation-for-the-authenticated-app
// - POST /app/installations/{installation_id}/access_tokens with `permissions` gives 201 with
//   `token` and `expires_at` (one hour):
//   https://docs.github.com/rest/apps/apps#create-an-installation-access-token-for-an-app
import { createSign } from 'node:crypto'

export interface InstallationTokenOptions {
  /** KILN_APP_ID: a positive integer. With no ID, each call fails: no role (fail closed). */
  appId: string | undefined
  /** KILN_PRIVATE_KEY: the PEM text. A value with `\n` in place of each line end also works. */
  privateKey: string | undefined
  /** The org of the installation, such as `Ember-Workbench`. */
  org: string
  /** The REST API of GitHub. */
  apiUrl: string
  fetch: typeof globalThis.fetch
  now: () => number
}

/** A token stays in use until 5 minutes before it expires. */
const MARGIN_MS = 5 * 60_000

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

/** The JWT of the app. The `iat` is 60 seconds in the past, for a clock that is not exact. */
export function appJwt(appId: number, privateKey: string, nowMs: number): string {
  const t = Math.floor(nowMs / 1000)
  const data = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iat: t - 60, exp: t + 540, iss: String(appId) })}`
  return `${data}.${createSign('RSA-SHA256').update(data).sign(privateKey, 'base64url')}`
}

/**
 * A function that gives an installation token of the app on `org`. It keeps the token until 5
 * minutes before it expires, and two calls at the same time share one request. A failure keeps
 * nothing, so the next call asks again. The error names the route and the status, never a value.
 */
export function installationTokens(options: InstallationTokenOptions): () => Promise<string> {
  const { org, now } = options
  const appId = /^[1-9][0-9]*$/.test(options.appId?.trim() ?? '')
    ? Number(options.appId)
    : undefined
  const privateKey = options.privateKey?.replace(/\\n/g, '\n')
  const api = options.apiUrl.replace(/\/+$/, '')
  let installation: number | undefined
  let kept: { token: string; until: number } | undefined
  let running: Promise<string> | undefined

  async function call(method: 'GET' | 'POST', path: string, key: string, body?: unknown) {
    const response = await options.fetch(`${api}${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${appJwt(appId!, key, now())}`,
        'x-github-api-version': '2022-11-28',
        'user-agent': 'kiln-server',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${method} ${path}`)
    // The error of a bad body quotes the body, and the body can hold the token: name the route.
    try {
      return (await response.json()) as Record<string, unknown>
    } catch {
      throw new Error(`GitHub gave a body that is not JSON to ${method} ${path}`)
    }
  }

  async function fresh(): Promise<string> {
    if (appId === undefined || !privateKey)
      throw new Error(
        'The server has no KILN_APP_ID or no KILN_PRIVATE_KEY, so it reads no role from GitHub',
      )
    if (installation === undefined) {
      const found = await call('GET', `/orgs/${encodeURIComponent(org)}/installation`, privateKey)
      if (typeof found['id'] !== 'number')
        throw new Error(`GitHub gave no installation ID for the org ${org}`)
      installation = found['id']
    }
    let answer: Record<string, unknown>
    try {
      answer = await call(
        'POST',
        `/app/installations/${installation}/access_tokens`,
        privateKey,
        // Only the organization permission Members: read, even when the app has more.
        { permissions: { members: 'read' } },
      )
    } catch (error) {
      // The app may be installed again with a new ID: find it again at the next call.
      installation = undefined
      throw error
    }
    const token = answer['token']
    const expires = Date.parse(String(answer['expires_at']))
    if (typeof token !== 'string' || token === '' || Number.isNaN(expires))
      throw new Error('GitHub gave no installation token')
    kept = { token, until: expires - MARGIN_MS }
    return token
  }

  return () => {
    if (kept && now() < kept.until) return Promise.resolve(kept.token)
    kept = undefined
    running ??= fresh().finally(() => {
      running = undefined
    })
    return running
  }
}
