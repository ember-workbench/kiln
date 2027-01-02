// The server of the PWA (FR-3, FR-29): the auth worker and its GitHub App. Kiln checks a server
// with GET /health before it uses it. The answer gives the client ID of the app, so the PWA
// needs no build setting for it. The routes are in worker/src/routes.ts.

/** The server that the Kiln project hosts (DEC-15). */
export const HOSTED_SERVER = 'https://kiln-auth.ember-workbench.dev'

/** The answer of GET /health. */
export interface ServerHealth {
  /** The API version of the worker. Kiln needs major version 1. */
  kiln: string
  app: { slug: string; clientId: string }
}

export class ServerError extends Error {
  override name = 'ServerError'
}

/** The URL of the server, with no slash at the end. */
export function serverUrl(url: string): string {
  if (!url.startsWith('https://')) throw new ServerError('The server URL must start with https://')
  return url.replace(/\/+$/, '')
}

/**
 * The auth server of the sign-in: the server of the build (`KILN_SERVER`, in `APP.server` of the
 * app config), else the hosted server. The build sets it, so no page or user can change it.
 */
export function signInServer(setting: unknown): string {
  return typeof setting === 'string' && setting !== '' ? serverUrl(setting) : HOSTED_SERVER
}

export async function checkServer(
  url: string,
  fetch: typeof globalThis.fetch,
): Promise<ServerHealth> {
  let response: Response
  try {
    response = await fetch(`${serverUrl(url)}/health`, { headers: { accept: 'application/json' } })
  } catch (error) {
    if (error instanceof ServerError) throw error
    throw new ServerError('The server did not answer')
  }
  const body = (await response.json().catch(() => null)) as
    (Partial<ServerHealth> & { error?: string }) | null
  if (!response.ok)
    throw new ServerError(
      `The server answered HTTP ${response.status}: ${body?.error ?? 'no error text'}`,
    )
  if (typeof body?.kiln !== 'string' || typeof body.app?.clientId !== 'string')
    throw new ServerError('The server is not a Kiln server')
  if (body.kiln.split('.')[0] !== '1')
    throw new ServerError(`The server has API version ${body.kiln}. Kiln needs version 1.`)
  return { kiln: body.kiln, app: { slug: String(body.app.slug), clientId: body.app.clientId } }
}
