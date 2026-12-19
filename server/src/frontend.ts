import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'

/** Serve the portable PWA from the standalone server. API requests retain their own handlers. */
export function withFrontend(api: Hono, root: string, publicURL?: string) {
  const frontend = new Hono<{ Variables: { staticFile: boolean } }>()
  const websocket = publicURL ? new URL(publicURL).origin.replace(/^http/, 'ws') : ''
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    ["connect-src 'self' https://api.github.com", websocket].filter(Boolean).join(' '),
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ')

  frontend.use('*', async (c, next) => {
    await next()
    if (!c.get('staticFile')) return
    c.header('content-security-policy', policy)
    c.header('x-content-type-options', 'nosniff')
    c.header(
      'cache-control',
      c.req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    )
  })
  frontend.use('*', serveStatic({ root, onFound: (_path, c) => c.set('staticFile', true) }))
  frontend.all('*', c => api.fetch(c.req.raw))
  return frontend
}
