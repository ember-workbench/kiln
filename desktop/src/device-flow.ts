// The device flow of the Kiln GitHub App on the desktop (FR-2, DEC-25, ADR-0005). The main
// process asks github.com for a device code, the page shows the user code, and the main process
// polls until the user approves the app. No client secret: a desktop app cannot keep one.
//
// The routes are on github.com, not in the REST description. The source is the code of Octokit:
// - @octokit/oauth-methods 6.0.5, createDeviceCode: POST /login/device/code with client_id. A
//   GitHub App sends no scope. The answer has device_code, user_code, verification_uri,
//   expires_in and interval.
// - @octokit/oauth-methods 6.0.5, exchangeDeviceCode: POST /login/oauth/access_token with
//   client_id, device_code and grant_type urn:ietf:params:oauth:grant-type:device_code. An app
//   with expiring tokens also sends refresh_token, expires_in and refresh_token_expires_in.
// - @octokit/oauth-methods 6.0.5, oauthRequest: Accept: application/json, and an error comes
//   with HTTP 200 and the fields error and error_description.
// - @octokit/auth-oauth-device 8.0.5, waitForAccessToken: authorization_pending waits the
//   interval, slow_down waits the interval and 7 s, and each other error stops the poll.
// https://docs.github.com/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
import { GitHubError, GitHubErrorKind } from '@kiln/github'
import type { DeviceCode } from '@kiln/host'

export const GITHUB_URL = 'https://github.com'

const GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code'

/** The device code in the main process. The page gets only the fields of DeviceCode. */
export interface PendingCode extends DeviceCode {
  deviceCode: string
  /** Seconds between two polls. */
  interval: number
}

/** The tokens of one sign-in. They stay in the main process (NFR-1). */
export interface AppToken {
  token: string
  refreshToken: string | null
  expiresAt: string | null
  refreshTokenExpiresAt: string | null
}

export interface DeviceFlowDeps {
  fetch: typeof globalThis.fetch
  /** The client ID of the Kiln GitHub App. It is not a secret. */
  clientId: string
  /** github.com. The smoke test gives the URL of its fake GitHub. */
  githubUrl?: string
  now: () => number
  /** Waits, or rejects with the reason of the signal when the user cancels. */
  sleep: (ms: number, signal: AbortSignal) => Promise<void>
}

/** One call to an OAuth route of github.com. An error of GitHub comes with HTTP 200. */
async function oauth(
  deps: DeviceFlowDeps,
  path: string,
  body: Record<string, string>,
): Promise<Record<string, unknown>> {
  let res: Response
  try {
    res = await deps.fetch(`${deps.githubUrl ?? GITHUB_URL}${path}`, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new GitHubError(GitHubErrorKind.Network, 'Kiln could not reach github.com')
  }
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (!res.ok || data === null)
    throw new GitHubError(GitHubErrorKind.Http, `GitHub answered HTTP ${res.status}`)
  return data
}

const expiry = (now: number, seconds: unknown): string | null =>
  typeof seconds === 'number' ? new Date(now + seconds * 1000).toISOString() : null

const refused = (data: Record<string, unknown>) =>
  new GitHubError(
    GitHubErrorKind.Auth,
    `GitHub refused the sign-in: ${String(data.error_description ?? data.error)}`,
  )

/** The answer of POST /login/device/code. */
interface DeviceCodeAnswer {
  device_code: string
  user_code: string
  verification_uri: string
  expires_in: number
  interval: number
}

const isDeviceCode = (data: object): data is DeviceCodeAnswer => {
  const { device_code, user_code, verification_uri, expires_in, interval } =
    data as Partial<DeviceCodeAnswer>
  return (
    [device_code, user_code, verification_uri].every(field => typeof field === 'string') &&
    [expires_in, interval].every(field => typeof field === 'number')
  )
}

/** Asks GitHub for a device code and the user code that the page shows. */
export async function requestDeviceCode(deps: DeviceFlowDeps): Promise<PendingCode> {
  const data = await oauth(deps, '/login/device/code', { client_id: deps.clientId })
  if (typeof data.error === 'string') throw refused(data)
  if (!isDeviceCode(data))
    throw new GitHubError(GitHubErrorKind.Http, 'GitHub sent a device code with missing fields')
  // The page opens this URL in the browser of the system, so it must be a page of GitHub.
  if (!data.verification_uri.startsWith(`${GITHUB_URL}/`))
    throw new GitHubError(
      GitHubErrorKind.Http,
      'GitHub sent a verification page that is not on github.com',
    )
  return {
    userCode: data.user_code,
    verificationUri: data.verification_uri,
    expiresAt: expiry(deps.now(), data.expires_in)!,
    deviceCode: data.device_code,
    interval: data.interval,
  }
}

const expired = () =>
  new GitHubError(GitHubErrorKind.Auth, 'The code expired. Start the sign-in again.')

/** The tokens of an answer with no `authorization_pending` and no `slow_down`. */
function tokenOf(data: Record<string, unknown>, now: number): AppToken {
  if (data.error === 'access_denied')
    throw new GitHubError(GitHubErrorKind.Auth, 'You did not approve Kiln on GitHub.')
  if (data.error === 'expired_token') throw expired()
  if (typeof data.error === 'string') throw refused(data)
  if (typeof data.access_token !== 'string')
    throw new GitHubError(GitHubErrorKind.Http, 'GitHub sent no token')
  return {
    token: data.access_token,
    refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : null,
    expiresAt: expiry(now, data.expires_in),
    refreshTokenExpiresAt: expiry(now, data.refresh_token_expires_in),
  }
}

/**
 * Polls GitHub until the user approves the app, denies it, or the code expires. The signal
 * stops the poll when the user cancels.
 */
export async function pollForToken(
  deps: DeviceFlowDeps,
  code: PendingCode,
  signal: AbortSignal,
): Promise<AppToken> {
  let interval = code.interval
  const expiresAt = Date.parse(code.expiresAt)
  for (;;) {
    await deps.sleep(interval * 1000, signal)
    if (deps.now() >= expiresAt) throw expired()
    const data = await oauth(deps, '/login/oauth/access_token', {
      client_id: deps.clientId,
      device_code: code.deviceCode,
      grant_type: GRANT_TYPE,
    })
    if (signal.aborted) throw signal.reason
    if (data.error === 'slow_down') interval += 7
    else if (data.error !== 'authorization_pending') return tokenOf(data, deps.now())
  }
}

/** The wait between two polls in the main process. A cancel stops it at once. */
export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    const stop = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', stop, { once: true })
  })
}
