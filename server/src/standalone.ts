// A Kiln server of your own (Kiln Tracker FR-30): one Node HTTP server for the routes of the app
// and the Dovetail rooms, as the Docker image runs it. On Vercel, vercel.json sends each route to
// its function, and a cron job polls the flags. Here, one process does both.
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { getRequestListener } from '@hono/node-server'
import { nodeServer, type DovetailServer } from '@dovetail-ts/server'
import type { KilnUser } from './sessions.ts'

/** The path of the Dovetail rooms, as in vercel.json. */
const ROOMS = '/dovetail'

/** The time between two polls of the flags: 5 minutes, as the cron job of vercel.json. */
export const POLL_MS = 5 * 60 * 1000

export interface Standalone {
  url: string
  close(): Promise<void>
}

export interface StandaloneOptions {
  app: { fetch(request: Request): Response | Promise<Response> }
  rooms: DovetailServer<KilnUser>
}

/**
 * The Node HTTP server: `/dovetail/*` (and its WebSocket upgrade) goes to the Dovetail server,
 * and each other path goes to the app.
 */
export function standaloneServer({ app, rooms }: StandaloneOptions) {
  // `nodeServer` makes an HTTP/1 server: it has `closeAllConnections`.
  const http = nodeServer(rooms, { path: ROOMS }) as Server
  const dovetail = http.listeners('request') as ((
    req: IncomingMessage,
    res: ServerResponse,
  ) => void)[]
  http.removeAllListeners('request')
  const routes = getRequestListener(request => app.fetch(request))
  http.on('request', (req: IncomingMessage, res: ServerResponse) => {
    const path = (req.url ?? '/').split('?')[0]!
    if (path === ROOMS || path.startsWith(`${ROOMS}/`)) for (const run of dovetail) run(req, res)
    else void routes(req, res)
  })
  return {
    listen: (port: number, host: string) =>
      new Promise<Standalone>(resolve => {
        http.listen(port, host, () => {
          const address = http.address()
          const bound = typeof address === 'object' && address ? address.port : port
          resolve({
            url: `http://${host}:${bound}`,
            close: () =>
              new Promise<void>(done => {
                rooms.close()
                http.close(() => done())
                http.closeAllConnections()
              }),
          })
        })
      }),
  }
}

/** The request of the poll of the flags, or null with no `CRON_SECRET` (no poll). */
export function cronRequest(secret: string | undefined): Request | null {
  if (!secret) return null
  return new Request('http://localhost/cron/flags', {
    headers: { authorization: `Bearer ${secret}` },
  })
}
