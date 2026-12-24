// Benchdog Observe for kiln-auth: with KILN_OTLP_ENDPOINT, the Node server of the worker sends a
// span for each request, and each error as an issue. With no endpoint, telemetry is off. The
// worker sends no token, code, secret or body.
import type { AddressInfo } from 'node:net'
import { trace } from '@opentelemetry/api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { KILN_VERSION, type Telemetry } from '@kiln/telemetry'
import { fakeReceiver, spansOf, type Receiver } from '@kiln/telemetry/testing'
import { OPTIONAL_KEYS } from '../src/config.ts'
import { createNodeServer } from '../src/node.ts'
import { startWorkerTelemetry } from '../src/telemetry.ts'
import { deps, ENV, ORIGIN, SECRET } from './support.ts'

/** The OAuth code of the test: no span or log may hold it. */
const CODE = 'c0de42'

let telemetry: Telemetry | null = null
let receiver: Receiver | null = null
const servers: ReturnType<typeof createNodeServer>[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map(s => new Promise(done => s.close(done))))
  await telemetry?.shutdown()
  await receiver?.close()
  telemetry = null
  receiver = null
  vi.restoreAllMocks()
})

async function start(answers: (Response | Error)[], env: Record<string, string> = {}) {
  receiver = await fakeReceiver()
  telemetry = startWorkerTelemetry(
    { ...ENV, KILN_OTLP_ENDPOINT: receiver.url, ...env },
    {
      batch: false,
    },
  )
  const server = createNodeServer(deps(answers).deps)
  servers.push(server)
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  return {
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    receiver,
    telemetry: telemetry!,
  }
}

describe('the telemetry of the worker', () => {
  it('names KILN_OTLP_ENDPOINT as an optional setting', () => {
    expect(OPTIONAL_KEYS).toContain('KILN_OTLP_ENDPOINT')
  })

  it('starts nothing with no KILN_OTLP_ENDPOINT', () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
    expect(startWorkerTelemetry(ENV)).toBeNull()
    const span = trace.getTracer('test').startSpan('GET /health')
    expect(span.isRecording()).toBe(false)
    span.end()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends a span for each request, with the service, the environment and the release', async () => {
    const { base, receiver, telemetry } = await start([])
    expect((await fetch(`${base}/nowhere`)).status).toBe(404)
    await telemetry.flush()
    const [span] = spansOf(receiver)
    expect(span).toMatchObject({
      name: 'GET /nowhere',
      kind: 2,
      resource: {
        'service.name': 'kiln-auth',
        'deployment.environment.name': 'production',
        'service.version': KILN_VERSION,
      },
      attributes: { 'http.response.status_code': 404 },
    })
  })

  it('sends a failed exchange as an issue, with no code, secret or token', async () => {
    const { base, receiver, telemetry } = await start([new Error('GitHub did not answer')])
    const res = await fetch(`${base}/auth/token`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify({ code: CODE, redirectUri: 'https://kiln.ember-workbench.dev/' }),
    })
    expect(res.status).toBe(502)
    await telemetry.flush()
    await receiver.waitFor('/v1/logs')
    const span = spansOf(receiver).find(span => span.name === 'POST /auth/token')
    expect(span?.events?.map(event => event.name)).toEqual(['exception'])
    expect(receiver.bodies.get('/v1/logs')?.join('\n')).toContain('GitHub did not answer')
    for (const secret of [CODE, SECRET]) expect(receiver.all()).not.toContain(secret)
  })
})
