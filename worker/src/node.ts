// The worker as one Node HTTP server, for Railway and any other host that runs a process. It
// serves the same routes as the Vercel functions (`handle` of routes.ts), with no /api prefix,
// and a span for each request when telemetry is on (src/telemetry.ts).
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { serverSpan } from '@kiln/telemetry/spans'
import { handle, type WorkerDeps } from './routes.js'

export interface NodeOptions {
  /** The largest body in bytes. A token request is under 1 KB; a larger body gets 413. */
  maxBody?: number
}

class TooLarge extends Error {}

/** The body as text: each route of the worker reads JSON. */
async function readBody(req: IncomingMessage, max: number): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > max) throw new TooLarge()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** The headers of the Node request. A header with more than one value is one text. */
function headersOf(req: IncomingMessage): Headers {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers))
    if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value)
  return headers
}

/** The Node request as a fetch Request. */
async function toRequest(req: IncomingMessage, maxBody: number): Promise<Request> {
  const method = req.method ?? 'GET'
  const headers = headersOf(req)
  const body = method === 'GET' || method === 'HEAD' ? null : await readBody(req, maxBody)
  // A fixed base: the worker reads only the path, and a bad Host header must not break the URL.
  return new Request(new URL(req.url ?? '/', 'http://localhost'), { method, headers, body })
}

export function createNodeServer(
  deps: WorkerDeps,
  { maxBody = 64 * 1024 }: NodeOptions = {},
): Server {
  return createServer(async (req, res) => {
    try {
      // A server span for each request (Benchdog Observe). With telemetry off, it records nothing.
      const request = await toRequest(req, maxBody)
      const response = await serverSpan(request, () => handle(request, deps))
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(Buffer.from(await response.arrayBuffer()))
    } catch (error) {
      const large = error instanceof TooLarge
      res.writeHead(large ? 413 : 500, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      })
      res.end(JSON.stringify({ error: large ? 'The body is too large' : 'The worker failed' }))
    }
  })
}
