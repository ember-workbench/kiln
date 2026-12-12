// The server as Vercel functions. vercel.json sends /session and /health to `api/`, so a
// function can see the path with the /api prefix; the handler removes it, as in the worker.
import type { Hono } from 'hono'

export function withoutApiPrefix(app: Hono): (request: Request) => Promise<Response> {
  return async request => {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) url.pathname = url.pathname.slice('/api'.length)
    return app.fetch(new Request(url, request))
  }
}
