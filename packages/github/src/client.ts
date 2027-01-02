// The GitHub client of Kiln: one GraphQL call or one REST call, with `fetch`. The main process
// of the desktop app and WebHost of the PWA use the same client (DEC-19).
//
// Sources (spike FW-1 of the plan):
// - GraphQL: the schema of @octokit/graphql-schema 16.0.0, https://docs.github.com/graphql
// - REST: the description of @octokit/openapi 24.0.0, https://docs.github.com/rest
//   The media types `application/vnd.github+json` and `application/vnd.github.raw+json`, and
//   the headers X-RateLimit-Remaining and X-RateLimit-Reset, are in that description.
import { GitHubErrorKind, Method } from './enums.ts'

export const API_URL = 'https://api.github.com'

/** The cost and the rest of the GraphQL points, from `rateLimit { cost remaining resetAt }`. */
export interface RateLimit {
  cost: number
  remaining: number
  resetAt: string
}

export interface GraphQLAnswer<T> {
  /** The data of the query, without `rateLimit`. */
  data: T
  /** The `rateLimit` field of the query, or null when the query did not ask for it. */
  rateLimit: RateLimit | null
}

export interface RestAnswer<T> {
  status: number
  data: T
}

export interface RestOptions {
  body?: unknown
  /** `raw` reads a file of up to 100 MB as text (FW-1). The default is JSON. */
  media?: 'json' | 'raw'
}

export interface GitHubClientOptions {
  fetch: typeof globalThis.fetch
  /**
   * Called at each request, so that a refreshed token is used at once. With none, a request has no
   * token: the server at `apiUrl` adds it.
   */
  token?: () => string | Promise<string>
  apiUrl?: string
}

/** The options of one call. A call stops when its signal aborts. */
export interface CallOptions {
  signal?: AbortSignal
}

export interface GitHubClient {
  graphql<T = unknown>(
    query: string,
    variables?: Record<string, unknown>,
    options?: CallOptions,
  ): Promise<GraphQLAnswer<T>>
  rest<T = unknown>(method: Method, path: string, options?: RestOptions): Promise<RestAnswer<T>>
}

export class GitHubError extends Error {
  override name = 'GitHubError'
  readonly kind: GitHubErrorKind
  readonly status: number | undefined
  /** The `type` of the first GraphQL error, for example NOT_FOUND. */
  readonly type: string | undefined
  /** When the rate limit resets, as an ISO time. */
  readonly resetAt: string | undefined

  constructor(
    kind: GitHubErrorKind,
    message: string,
    details: { status?: number; type?: string; resetAt?: string } = {},
  ) {
    super(message)
    this.kind = kind
    this.status = details.status
    this.type = details.type
    this.resetAt = details.resetAt
  }
}

const MEDIA = {
  json: 'application/vnd.github+json',
  raw: 'application/vnd.github.raw+json',
} as const

export function createGitHubClient(options: GitHubClientOptions): GitHubClient {
  const apiUrl = options.apiUrl ?? API_URL

  async function send(
    method: Method,
    path: string,
    media: 'json' | 'raw',
    body?: unknown,
    signal?: AbortSignal,
  ) {
    if (!path.startsWith('/'))
      throw new GitHubError(GitHubErrorKind.Http, `The path must start with /: ${path}`)
    const headers: Record<string, string> = {
      accept: MEDIA[media],
      ...(options.token && { authorization: `Bearer ${await options.token()}` }),
    }
    if (body !== undefined) headers['content-type'] = 'application/json'
    let response: Response
    try {
      response = await options.fetch(`${apiUrl}${path}`, {
        method: method.value,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        ...(signal === undefined ? {} : { signal }),
      })
    } catch (error) {
      // A stop is not a failure of the network: the caller gets the reason of its signal.
      if (signal?.aborted) throw signal.reason
      throw new GitHubError(GitHubErrorKind.Network, `GitHub did not answer: ${String(error)}`)
    }
    if (!response.ok) throw await httpError(response)
    return response
  }

  return {
    async graphql<T>(
      query: string,
      variables: Record<string, unknown> = {},
      callOptions: CallOptions = {},
    ) {
      const { signal } = callOptions
      const response = await send(Method.Post, '/graphql', 'json', { query, variables }, signal)
      const answer = (await response.json()) as {
        data?: (T & { rateLimit?: RateLimit }) | null
        errors?: { type?: string; message: string }[]
      }
      const first = answer.errors?.[0]
      if (first) {
        throw new GitHubError(GitHubErrorKind.GraphQL, first.message, {
          status: response.status,
          ...(first.type === undefined ? {} : { type: first.type }),
        })
      }
      const { rateLimit = null, ...data } = answer.data ?? ({} as T & { rateLimit?: RateLimit })
      return { data: data as T, rateLimit }
    },

    async rest<T>(method: Method, path: string, restOptions: RestOptions = {}) {
      const media = restOptions.media ?? 'json'
      const response = await send(method, path, media, restOptions.body)
      if (media === 'raw') return { status: response.status, data: (await response.text()) as T }
      const text = await response.text()
      return { status: response.status, data: (text === '' ? null : JSON.parse(text)) as T }
    },
  }
}

async function httpError(response: Response): Promise<GitHubError> {
  const message = await response
    .json()
    .then((body: { message?: string }) => body.message ?? response.statusText)
    .catch(() => response.statusText)
  const status = response.status
  if (status === 401) return new GitHubError(GitHubErrorKind.Auth, message, { status })
  const remaining = response.headers.get('x-ratelimit-remaining')
  if ((status === 403 || status === 429) && (remaining === '0' || status === 429)) {
    const reset = Number(response.headers.get('x-ratelimit-reset'))
    return new GitHubError(GitHubErrorKind.RateLimit, message, {
      status,
      ...(reset > 0 ? { resetAt: new Date(reset * 1000).toISOString() } : {}),
    })
  }
  return new GitHubError(GitHubErrorKind.Http, message, { status })
}
