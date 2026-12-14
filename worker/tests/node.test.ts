import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { createNodeServer } from '../src/node.ts'
import { createHandler } from '../src/vercel.ts'
import { deps, json, ORIGIN, SECRET } from './support.ts'

type Deps = ReturnType<typeof deps>

const servers: ReturnType<typeof createNodeServer>[] = []
afterEach(() => Promise.all(servers.splice(0).map(s => new Promise(done => s.close(done)))))

/** Starts the Node server on a free port of 127.0.0.1 and returns its base URL. */
async function start(d: Deps['deps'], options?: Parameters<typeof createNodeServer>[1]) {
  const server = createNodeServer(d, options)
  servers.push(server)
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

interface Call {
  method: string
  path: string
  headers?: Record<string, string>
  body?: string
}

const KEPT = ['content-type', 'cache-control', 'access-control-allow-origin', 'vary']

async function seen(res: Response) {
  const headers = Object.fromEntries(KEPT.map(key => [key, res.headers.get(key)]))
  return { status: res.status, headers, body: await res.text() }
}

/** The answer of the Node server and of the Vercel functions to one call, with the same fakes. */
async function both(
  call: Call,
  answers: () => (Response | Error)[] = () => [],
  env?: Deps['deps']['env'],
) {
  const node = deps(answers(), env as Record<string, string>)
  const vercel = deps(answers(), env as Record<string, string>)
  const init = { method: call.method, headers: call.headers ?? {}, body: call.body ?? null }
  const base = await start(node.deps)
  const fromNode = await seen(await fetch(`${base}${call.path}`, init))
  const fromVercel = await seen(
    await createHandler(vercel.deps)(
      new Request(`https://kiln-auth.ember-workbench.dev/api${call.path}`, init),
    ),
  )
  return { fromNode, fromVercel, node, vercel }
}

const post = (body: unknown, origin = ORIGIN): Call => ({
  method: 'POST',
  path: '/auth/token',
  headers: { origin, 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

describe('the worker as a Node server (Railway)', () => {
  it('answers a preflight of /auth/token as the Vercel functions do', async () => {
    const { fromNode, fromVercel } = await both({
      method: 'OPTIONS',
      path: '/auth/token',
      headers: { origin: ORIGIN },
    })
    expect(fromNode.status).toBe(204)
    expect(fromNode.headers['access-control-allow-origin']).toBe(ORIGIN)
    expect(fromNode).toEqual(fromVercel)
  })

  it('refuses an origin that is not allowed, as the Vercel functions do', async () => {
    const { fromNode, fromVercel } = await both(
      post({ code: 'c', redirectUri: 'r' }, 'https://evil.test'),
    )
    expect(fromNode.status).toBe(403)
    expect(fromNode).toEqual(fromVercel)
  })

  it('answers 404 for a path with no route, as the Vercel functions do', async () => {
    const { fromNode, fromVercel } = await both({ method: 'GET', path: '/nothing' })
    expect(fromNode.status).toBe(404)
    expect(fromNode).toEqual(fromVercel)
  })

  it('names the missing settings in GET /health, as the Vercel functions do', async () => {
    const { fromNode, fromVercel } = await both({ method: 'GET', path: '/health' }, () => [], {})
    expect(fromNode.status).toBe(500)
    expect(JSON.parse(fromNode.body).error).toMatch(/KILN_APP_ID/)
    expect(fromNode).toEqual(fromVercel)
  })

  it('sends the JSON body of POST /auth/token to GitHub, as the Vercel functions do', async () => {
    const answers = () => [json({ access_token: 'ghu_x', expires_in: 28800 })]
    const { fromNode, fromVercel, node } = await both(
      post({ code: 'the-code', redirectUri: `${ORIGIN}/` }),
      answers,
    )
    expect(fromNode.status).toBe(200)
    expect(JSON.parse(fromNode.body).accessToken).toBe('ghu_x')
    expect(fromNode).toEqual(fromVercel)
    expect(JSON.parse(node.sent[0]!.body!)).toMatchObject({
      code: 'the-code',
      client_secret: SECRET,
    })
    expect(node.logs[0]).toMatch(/^POST \/auth\/token 200/)
  })

  it('keeps the query out of the path that the worker logs', async () => {
    const node = deps([])
    const base = await start(node.deps)
    await fetch(`${base}/nothing?code=secret`)
    expect(node.logs[0]).toMatch(/^GET \/nothing 404/)
  })

  it('refuses a body over the limit with 413, and does not call GitHub', async () => {
    const node = deps([])
    const base = await start(node.deps, { maxBody: 16 })
    const res = await fetch(`${base}/auth/token`, post({ code: 'x'.repeat(64), redirectUri: 'r' }))
    expect(res.status).toBe(413)
    expect(node.sent).toEqual([])
  })
})
