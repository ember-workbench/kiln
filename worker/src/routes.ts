// The auth worker of Kiln (DEC-15, ADR-0004): the routes of the plan's API section for WI-1.
// It stores nothing: no database, no file and no cache (NFR-3). It logs the route, the status
// and the time in ms, and never a token, a code, a key or a body.
//
// The OAuth routes of GitHub are on github.com, not in the REST description. The source is the
// implementation of @octokit/oauth-methods 6.0.5 (exchangeWebFlowCode, refreshToken):
// POST /login/oauth/access_token with Accept: application/json. GitHub answers an error with
// HTTP 200 and the fields error and error_description.
// https://docs.github.com/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
import { recordError } from '@kiln/telemetry/spans'
import { appJwt } from './app.js'
import { ConfigError, readConfig, type WorkerConfig } from './config.js'

/** The version of the API of the worker. Kiln reads it in GET /health. */
export const API_VERSION = '1.0.0'

const OAUTH_TOKEN_URL = 'https://github.com/login/oauth/access_token'
const API_URL = 'https://api.github.com'

export interface WorkerDeps {
  fetch: typeof globalThis.fetch
  env: Record<string, string | undefined>
  now: () => number
  log: (line: string) => void
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function handle(request: Request, deps: WorkerDeps): Promise<Response> {
  const started = deps.now()
  const path = new URL(request.url).pathname
  let response: Response
  try {
    response = await route(request, path, deps)
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500
    // An error of 500 or more goes on the span of the request: Benchdog shows it as an issue.
    if (status >= 500) recordError(error)
    const message =
      error instanceof HttpError || error instanceof ConfigError
        ? error.message
        : 'The worker failed'
    response = answer({ error: message }, status)
  }
  deps.log(`${request.method} ${path} ${response.status} ${Math.max(0, deps.now() - started)}ms`)
  return response
}

/** What a route needs: the request, its `Origin` header, the config and the dependencies. */
interface Call {
  request: Request
  origin: string | null
  config: WorkerConfig
  deps: WorkerDeps
}

const refusedOrigin = () => answer({ error: 'This origin may not call the worker' }, 403)

/** The token routes: the exchange of a code, and the refresh of a token. */
async function tokenRoute(
  { request, origin, config, deps }: Call,
  exchangeOf: typeof exchange,
): Promise<Response> {
  if (origin === null || !config.allowedOrigins.includes(origin)) return refusedOrigin()
  if (request.method === 'OPTIONS') return preflight(origin)
  if (request.method !== 'POST') return withCors(answer({ error: 'Use POST' }, 405), origin)
  return withCors(await exchangeOf(config, await readJson(request), deps), origin)
}

/** `GET /health`. Each caller can read it; a page of an allowed origin also gets CORS headers. */
async function healthRoute({ request, origin, config, deps }: Call): Promise<Response> {
  const allowedOrigin = origin !== null && config.allowedOrigins.includes(origin) ? origin : null
  if (request.method === 'OPTIONS')
    return allowedOrigin === null ? refusedOrigin() : preflight(allowedOrigin, 'GET')
  const health = answer(await healthOf(config, deps))
  return allowedOrigin === null ? health : withCors(health, allowedOrigin)
}

async function route(request: Request, path: string, deps: WorkerDeps): Promise<Response> {
  const callOf = (): Call => ({
    request,
    origin: request.headers.get('origin'),
    config: readConfig(deps.env),
    deps,
  })
  if (path === '/auth/token') return tokenRoute(callOf(), exchange)
  if (path === '/auth/refresh') return tokenRoute(callOf(), refresh)
  if (path === '/health' && (request.method === 'GET' || request.method === 'OPTIONS'))
    return healthRoute(callOf())
  return answer({ error: 'No such route' }, 404)
}

async function exchange(config: WorkerConfig, body: Record<string, unknown>, deps: WorkerDeps) {
  const { code, redirectUri } = body
  if (typeof code !== 'string' || code === '' || typeof redirectUri !== 'string')
    throw new HttpError(400, 'Send the code and the redirectUri')
  return oauth(
    deps,
    {
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: redirectUri,
    },
    400,
  )
}

async function refresh(config: WorkerConfig, body: Record<string, unknown>, deps: WorkerDeps) {
  const { refreshToken } = body
  if (typeof refreshToken !== 'string' || refreshToken === '')
    throw new HttpError(400, 'Send the refreshToken')
  return oauth(
    deps,
    {
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    },
    401,
  )
}

/** One call to the OAuth token route of GitHub. A refusal of GitHub gives `refusedStatus`. */
async function oauth(deps: WorkerDeps, params: Record<string, string>, refusedStatus: number) {
  const res = await call(deps, OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(params),
  })
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (data === null || !res.ok) throw new HttpError(502, `GitHub answered HTTP ${res.status}`)
  if (typeof data.error === 'string') return answer({ error: data.error }, refusedStatus)
  return answer(tokensOf(data))
}

/** The tokens in the answer of GitHub, with the names of the API of the worker. */
function tokensOf(data: Record<string, unknown>) {
  if (typeof data.access_token !== 'string') throw new HttpError(502, 'GitHub sent no token')
  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in ?? null,
    refreshToken: data.refresh_token ?? null,
    refreshTokenExpiresIn: data.refresh_token_expires_in ?? null,
  }
}

async function healthOf(config: WorkerConfig, deps: WorkerDeps) {
  const res = await call(deps, `${API_URL}/app`, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${appJwt(config.appId, config.privateKey, deps.now())}`,
    },
  })
  if (!res.ok) throw new HttpError(502, `GitHub refused the key of the app (HTTP ${res.status})`)
  const app = (await res.json()) as { slug: string; client_id: string }
  return { kiln: API_VERSION, app: { slug: app.slug, clientId: app.client_id } }
}

async function call(deps: WorkerDeps, url: string, init: RequestInit): Promise<Response> {
  try {
    return await deps.fetch(url, init)
  } catch {
    throw new HttpError(502, 'GitHub did not answer')
  }
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null)
  if (body === null || typeof body !== 'object' || Array.isArray(body))
    throw new HttpError(400, 'Send a JSON object')
  return body as Record<string, unknown>
}

function answer(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

function withCors(response: Response, origin: string): Response {
  response.headers.set('access-control-allow-origin', origin)
  response.headers.set('vary', 'Origin')
  return response
}

function preflight(origin: string, method = 'POST'): Response {
  return withCors(
    new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-methods': method,
        'access-control-allow-headers': 'content-type',
        'access-control-max-age': '600',
      },
    }),
    origin,
  )
}
