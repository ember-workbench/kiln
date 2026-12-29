// Benchdog Observe for the Node services of Kiln. With no endpoint, nothing starts and nothing
// goes out. With an endpoint, the spans and the logs reach the OTLP receiver with the service,
// the environment and the release, and the redaction of Kiln removes each token, cookie and
// secret first.
import { trace } from '@opentelemetry/api'
import pg from 'pg'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  KILN_RULES,
  KILN_VERSION,
  emitLog,
  instrumentPg,
  recordError,
  releaseOf,
  serverSpan,
  startTelemetry,
  type Telemetry,
} from '@kiln/telemetry'
import { fakeReceiver, spansOf, type Receiver } from '@kiln/telemetry/testing'

const GITHUB_TOKEN = 'ghu_16C7e42F292c6912E7710c838347Ae178B4a'
const SESSION = 's_AbCdEfGhIjKlMnOpQrStUvWxYz012345'
const ROOM_TOKEN = 'r_AbCdEfGhIjKlMnOpQrStUvWxYz012345'
const JWT = 'eyJhbGciOiJSUzI1NiJ9.eyJpc3MiOiI2MDkwMDczIn0.c2lnbmF0dXJl'
// The values are here, not next to `recordException`: an issue record also has 5 lines of the
// code around each frame (the context lines of Benchdog), so a literal there would go out.
const CODE = 'c0de42'
const STATE = 'st4te'
const PASSWORD = 'hunter2'
const PLAIN = 'plain-secret'

let telemetry: Telemetry | null = null
let receiver: Receiver | null = null
afterEach(async () => {
  await telemetry?.shutdown()
  await receiver?.close()
  telemetry = null
  receiver = null
  vi.restoreAllMocks()
})

async function started(extra: Partial<Parameters<typeof startTelemetry>[0]> = {}) {
  receiver = await fakeReceiver()
  telemetry = startTelemetry({
    service: 'kiln-server',
    environment: 'production',
    release: '0.4.0',
    endpoint: receiver.url,
    batch: false,
    ...extra,
  })
  return { telemetry: telemetry!, receiver }
}

describe('startTelemetry', () => {
  it('starts nothing with no endpoint: no exporter, no recording span and no request', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
    for (const endpoint of [undefined, '', '  ']) {
      expect(
        startTelemetry({
          service: 'kiln-server',
          environment: 'production',
          release: '1',
          endpoint,
        }),
      ).toBeNull()
    }
    const span = trace.getTracer('test').startSpan('GET /health')
    expect(span.isRecording()).toBe(false)
    span.end()
    emitLog('GET /health 200 1ms')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends the spans to the receiver with the service, the environment and the release', async () => {
    const { telemetry, receiver } = await started({ commit: 'a'.repeat(40) })
    trace.getTracer('test').startSpan('GET /health').end()
    await telemetry.flush()
    const [span] = spansOf(receiver)
    expect(span?.name).toBe('GET /health')
    expect(span?.resource).toMatchObject({
      'service.name': 'kiln-server',
      'deployment.environment.name': 'production',
      'service.version': '0.4.0',
      'vcs.ref.head.revision': 'a'.repeat(40),
    })
  })

  it('sends the log lines to the receiver', async () => {
    const { telemetry, receiver } = await started()
    emitLog('kiln server: the poll gave 500', 'error')
    await telemetry.flush()
    await receiver.waitFor('/v1/logs')
    const body = receiver.bodies.get('/v1/logs')?.join('\n') ?? ''
    expect(body).toContain('kiln server: the poll gave 500')
    expect(body).toContain('"severityText":"ERROR"')
  })

  it('redacts each token, cookie and secret before the export', async () => {
    const { telemetry, receiver } = await started()
    const span = trace.getTracer('test').startSpan('POST /session', {
      attributes: {
        'http.request.header.authorization': `Bearer ${SESSION}`,
        'http.request.header.cookie': `__Host-kiln_benchdog=${SESSION}`,
        'http.response.header.set-cookie': `__Host-kiln_benchdog_state=${SESSION}`,
        'url.full': `https://kiln-api.ember-workbench.dev/benchdog/callback?code=${CODE}&state=${STATE}`,
        'server.address': `https://benchdog:${PASSWORD}@clickhouse.railway.internal:8123`,
        'db.query.text': `select ${GITHUB_TOKEN}`,
        token: PLAIN,
      },
    })
    span.recordException(new Error(`GitHub refused ${GITHUB_TOKEN} with ${JWT}`))
    span.end()
    emitLog(
      `the token ${GITHUB_TOKEN} and the session ${SESSION} and ${ROOM_TOKEN} and Bearer abc.def`,
    )
    await telemetry.flush()
    await receiver.waitFor('/v1/logs')
    const sent = receiver.all()
    for (const secret of [GITHUB_TOKEN, SESSION, ROOM_TOKEN, JWT, CODE, STATE, PASSWORD, PLAIN])
      expect(sent).not.toContain(secret)
    expect(sent).toContain('[REDACTED]')
    // The rest of the URL stays, so the trace still names the route.
    expect(sent).toContain('/benchdog/callback?code=[REDACTED]&state=[REDACTED]')
  })

  it('turns an error into an issue record', async () => {
    const { telemetry, receiver } = await started()
    await serverSpan(new Request('http://localhost/auth/token', { method: 'POST' }), async () => {
      recordError(new Error('GitHub did not answer'))
      return new Response('{}', { status: 500 })
    })
    await telemetry.flush()
    await receiver.waitFor('/v1/logs')
    const [span] = spansOf(receiver)
    expect(span?.events?.map(event => event.name)).toEqual(['exception'])
    expect(receiver.bodies.get('/v1/logs')?.join('\n')).toContain('benchdog.fingerprint')
  })
})

describe('the fetch spans', () => {
  it('give a client span to a fetch, with no secret of the query, and none to a quiet origin', async () => {
    const other = await fakeReceiver()
    const quiet = await fakeReceiver()
    try {
      const { telemetry, receiver } = await started({ quietOrigins: [quiet.url] })
      await fetch(`${other.url}/login/oauth/access_token?client_secret=s3cret`, { method: 'POST' })
      await fetch(`${quiet.url}/?query=select`, { method: 'POST' })
      await telemetry.flush()
      const spans = spansOf(receiver)
      expect(spans.map(span => span.kind)).toEqual([3])
      expect(String(spans[0]?.attributes['url.full'])).toContain('client_secret=[REDACTED]')
      expect(receiver.all()).not.toContain('s3cret')
      expect(receiver.all()).not.toContain(quiet.url)
    } finally {
      await other.close()
      await quiet.close()
    }
  })
})

describe('serverSpan', () => {
  it('makes a server span with the method, the path and the status, and no query', async () => {
    const { telemetry, receiver } = await started()
    const res = await serverSpan(
      new Request('http://localhost/auth/token?code=c0de42', {
        method: 'POST',
        headers: { traceparent: `00-${'1'.repeat(32)}-${'2'.repeat(16)}-01` },
      }),
      async () => new Response('{}', { status: 201 }),
    )
    expect(res.status).toBe(201)
    await telemetry.flush()
    const [span] = spansOf(receiver)
    expect(span).toMatchObject({
      name: 'POST /auth/token',
      kind: 2,
      traceId: '1'.repeat(32),
      parentSpanId: '2'.repeat(16),
      attributes: {
        'http.request.method': 'POST',
        'url.path': '/auth/token',
        'http.response.status_code': 201,
      },
    })
    expect(receiver.all()).not.toContain('c0de42')
  })

  it('only runs the handler when telemetry is off', async () => {
    const res = await serverSpan(new Request('http://localhost/health'), async () =>
      Response.json({ ok: true }),
    )
    expect(await res.json()).toEqual({ ok: true })
  })
})

describe('the redaction rules of Kiln', () => {
  it('mask by key, by detector and by pattern, with no hash (no salt needed)', () => {
    expect(KILN_RULES.redact?.every(rule => rule.action === 'mask')).toBe(true)
    expect(KILN_RULES.redact?.some(rule => rule.keys?.includes('authorization'))).toBe(true)
  })
})

describe('releaseOf', () => {
  it('is the git SHA of the build when the host gives it, else the version of Kiln', () => {
    expect(releaseOf({})).toBe(KILN_VERSION)
    expect(releaseOf({ RAILWAY_GIT_COMMIT_SHA: 'B'.repeat(40) })).toBe('b'.repeat(40))
    expect(releaseOf({ RAILWAY_GIT_COMMIT_SHA: 'not a sha' })).toBe(KILN_VERSION)
  })
})

// The pg spans need a real Postgres server. CI sets KILN_TEST_DATABASE_URL to its Postgres service.
const url = process.env.KILN_TEST_DATABASE_URL
describe.skipIf(!url)('instrumentPg on a Postgres server', () => {
  it('gives a client span for each query, with no value of a parameter', async () => {
    const { telemetry, receiver } = await started()
    instrumentPg(pg)
    const pool = new pg.Pool({ connectionString: url, max: 1 })
    try {
      await pool.query('select $1::text as secret', [GITHUB_TOKEN])
    } finally {
      await pool.end()
    }
    await telemetry.flush()
    const query = spansOf(receiver).find(span => span.attributes['db.system'] === 'postgresql')
    expect(query?.kind).toBe(3)
    expect(receiver.all()).not.toContain(GITHUB_TOKEN)
  })
})
