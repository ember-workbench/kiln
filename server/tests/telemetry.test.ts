// Benchdog Observe for kiln-server: with KILN_OTLP_ENDPOINT, the server sends a span for each
// request to the Collector, with the service, the environment and the release. With no endpoint,
// telemetry is off and the server works as before. The CORS of the Kiln routes allows the trace
// headers, so a click of the PWA and the spans of the server are one trace.
import { trace } from '@opentelemetry/api'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { KILN_VERSION, type Telemetry } from '@kiln/telemetry'
import { fakeReceiver, spansOf, type Receiver } from '@kiln/telemetry/testing'
import { createApp } from '../src/app.ts'
import { readServerEnv, readStandaloneEnv } from '../src/config.ts'
import { observeStoreOf, startServerTelemetry } from '../src/telemetry.ts'
import { ENV, ORIGIN, migratedDatabase, serverDeps } from './support.ts'

let telemetry: Telemetry | null = null
let receiver: Receiver | null = null
afterEach(async () => {
  await telemetry?.shutdown()
  await receiver?.close()
  telemetry = null
  receiver = null
  vi.restoreAllMocks()
})

describe('the settings of Observe', () => {
  it('read KILN_OTLP_ENDPOINT as a setting of the server of your own, with no default', () => {
    expect(readStandaloneEnv(ENV).KILN_OTLP_ENDPOINT).toBeUndefined()
    const set = { ...ENV, KILN_OTLP_ENDPOINT: 'http://collector.railway.internal:4318' }
    expect(readStandaloneEnv(set).KILN_OTLP_ENDPOINT).toBe('http://collector.railway.internal:4318')
  })

  it('read KILN_OBSERVE_CLICKHOUSE_URL as a secret, with no default', () => {
    expect(readServerEnv(ENV).KILN_OBSERVE_CLICKHOUSE_URL).toBeUndefined()
    const url = 'http://benchdog:pw@clickhouse.railway.internal:8123'
    expect(
      readServerEnv({ ...ENV, KILN_OBSERVE_CLICKHOUSE_URL: url }).KILN_OBSERVE_CLICKHOUSE_URL,
    ).toBe(url)
  })
})

describe('startServerTelemetry', () => {
  it('starts nothing with no KILN_OTLP_ENDPOINT', () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
    expect(startServerTelemetry(ENV)).toBeNull()
    const span = trace.getTracer('test').startSpan('GET /health')
    expect(span.isRecording()).toBe(false)
    span.end()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('the spans of the requests', () => {
  let db: KilnDatabase
  beforeEach(async () => {
    db = (await migratedDatabase()).db
  }, 30_000)

  async function serve(source: Record<string, string> = {}) {
    receiver = await fakeReceiver()
    telemetry = startServerTelemetry(
      { ...ENV, KILN_OTLP_ENDPOINT: receiver.url, ...source },
      { batch: false },
    )
    const app = createApp(serverDeps(db, [], ENV).deps)
    return { app, receiver, telemetry: telemetry! }
  }

  it('sends a server span with the service, the environment and the release', async () => {
    const { app, receiver, telemetry } = await serve({ RAILWAY_GIT_COMMIT_SHA: 'c'.repeat(40) })
    const res = await app.fetch(new Request('https://kiln-api.ember-workbench.dev/health'))
    expect(res.status).toBe(200)
    await telemetry.flush()
    const span = spansOf(receiver).find(span => span.name === 'GET /health')
    expect(span?.kind).toBe(2)
    expect(span?.resource).toMatchObject({
      'service.name': 'kiln-server',
      'deployment.environment.name': 'production',
      'service.version': 'c'.repeat(40),
    })
    expect(span?.attributes['http.response.status_code']).toBe(200)
  })

  it('takes the release from the version of Kiln when the build has no git SHA', async () => {
    const { app, receiver, telemetry } = await serve()
    await app.fetch(new Request('https://kiln-api.ember-workbench.dev/health'))
    await telemetry.flush()
    expect(spansOf(receiver)[0]?.resource['service.version']).toBe(KILN_VERSION)
  })

  it('continues the trace of the traceparent of the PWA', async () => {
    const { app, receiver, telemetry } = await serve()
    const traceId = '4bf92f3577b34da6a3ce929d0e0e4736'
    await app.fetch(
      new Request('https://kiln-api.ember-workbench.dev/health', {
        headers: { origin: ORIGIN, traceparent: `00-${traceId}-00f067aa0ba902b7-01` },
      }),
    )
    await telemetry.flush()
    const span = spansOf(receiver).find(span => span.name === 'GET /health')
    expect(span?.traceId).toBe(traceId)
    expect(span?.parentSpanId).toBe('00f067aa0ba902b7')
  })

  it('puts no query, token or session of the request in a span', async () => {
    const { app, receiver, telemetry } = await serve()
    await app.fetch(
      new Request(
        'https://kiln-api.ember-workbench.dev/benchdog/callback?code=c0de42&state=st4te',
        {
          headers: {
            authorization: 'Bearer s_AbCdEfGhIjKlMnOpQrStUvWxYz012345',
            cookie: '__Host-kiln_benchdog=s_AbCdEfGhIjKlMnOpQrStUvWxYz012345',
          },
        },
      ),
    )
    await telemetry.flush()
    const sent = receiver.all()
    expect(sent).toContain('/benchdog/callback')
    for (const secret of ['c0de42', 'st4te', 's_AbCdEfGhIjKlMnOpQrStUvWxYz012345'])
      expect(sent).not.toContain(secret)
  })
})

describe('the CORS of the Kiln routes', () => {
  it('allows traceparent, tracestate and baggage from the origins of the apps', async () => {
    const { db } = await migratedDatabase()
    const app = createApp(serverDeps(db, [], ENV).deps)
    const res = await app.fetch(
      new Request('https://kiln-api.ember-workbench.dev/session', {
        method: 'OPTIONS',
        headers: {
          origin: ORIGIN,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type,traceparent',
        },
      }),
    )
    const allowed = res.headers.get('access-control-allow-headers')?.split(',') ?? []
    expect(allowed).toEqual(
      expect.arrayContaining([
        'content-type',
        'authorization',
        'traceparent',
        'tracestate',
        'baggage',
      ]),
    )
  }, 30_000)
})

describe('observeStoreOf', () => {
  it('gives no store with no KILN_OBSERVE_CLICKHOUSE_URL', () => {
    expect(observeStoreOf(readServerEnv(ENV), globalThis.fetch)).toBeUndefined()
  })

  it('gives a ClickHouse store on the URL, with the user and the password out of the URL', async () => {
    const sent: { url: string; headers: Headers }[] = []
    const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
      sent.push({ url: String(input), headers: new Headers(init.headers) })
      return new Response('')
    }) as typeof globalThis.fetch
    const env = readServerEnv({
      ...ENV,
      KILN_OBSERVE_CLICKHOUSE_URL: 'http://benchdog:pw@clickhouse.railway.internal:8123',
    })
    const store = observeStoreOf(env, fetch)
    expect(
      await store!.logs('production', {
        from: '2026-12-15T00:00:00.000Z',
        to: '2026-12-15T01:00:00.000Z',
        limit: 10,
      }),
    ).toEqual([])
    expect(new URL(sent[0]!.url).origin).toBe('http://clickhouse.railway.internal:8123')
    expect(sent[0]!.url).not.toContain('pw')
    expect(sent[0]!.headers.get('x-clickhouse-user')).toBe('benchdog')
  })
})
