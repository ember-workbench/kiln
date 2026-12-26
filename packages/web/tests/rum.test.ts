// Benchdog Observe in the PWA (the RUM core of @benchdog-ts/rum). A build with no endpoint sends
// nothing. The PWA uses the cookieless mode of OBSERVE.md section 3.2: it shows no consent
// banner, keeps no ID, and sends only page views, web vitals and errors with no ID. The
// `traceparent` goes only to the Kiln server, so a click and the spans of the server are one trace.
import { createRum, type Rum } from '@benchdog-ts/rum'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RUM_SERVICE, rumOptions, startRum } from '@kiln/web'

const ENDPOINT = 'https://otel.ember-workbench.dev'
const API = 'https://kiln-api.ember-workbench.dev'
const config = { endpoint: ENDPOINT, release: '0.4.0', trackerServer: API }

let rum: Rum | null = null
afterEach(() => {
  rum?.stop()
  rum = null
  vi.unstubAllGlobals()
})

describe('rumOptions', () => {
  it('gives no options with no endpoint, so a build with no endpoint sends nothing', () => {
    for (const endpoint of [null, undefined, '', ' '])
      expect(rumOptions({ ...config, endpoint })).toBeNull()
  })

  it('names the service kiln-app, the environment production and the release of the build', () => {
    expect(rumOptions(config)).toMatchObject({
      endpoint: ENDPOINT,
      service: RUM_SERVICE,
      environment: 'production',
      release: '0.4.0',
    })
    expect(RUM_SERVICE).toBe('kiln-app')
  })

  it('propagates the trace only to the origin of the Kiln server', () => {
    expect(rumOptions({ ...config, trackerServer: `${API}/kiln/` })?.propagate).toEqual([API])
    expect(rumOptions({ ...config, trackerServer: null })?.propagate).toEqual([])
  })

  it('uses the cookieless mode: no choice, no ID, and no span or event goes out', () => {
    const consent = rumOptions(config)!.consent!
    expect(consent.hasChoice()).toBe(false)
    expect(consent.identity()).toEqual({ anonymousId: null, session: null, actor: null })
    expect(consent.decision('page_view')).toBe('anonymous')
    expect(consent.decision('error')).toBe('anonymous')
    expect(consent.decision('span')).toBe('drop')
    expect(consent.decision('event')).toBe('drop')
    expect(consent.decision('replay')).toBe('drop')
  })

  it('redacts the messages of errors with the rules of Kiln', () => {
    expect(rumOptions(config)?.rules?.redact?.length).toBeGreaterThan(0)
  })
})

describe('startRum', () => {
  it('starts nothing with no endpoint', () => {
    const create = vi.fn()
    expect(startRum({ ...config, endpoint: null }, create)).toBeNull()
    expect(create).not.toHaveBeenCalled()
  })

  it('sends traceparent to the Kiln server only, and no ID with a page view', async () => {
    const sent: { url: string; headers: Headers }[] = []
    vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
      sent.push({ url: String(input), headers: new Headers(init.headers) })
      return new Response('{}')
    })
    const bodies: string[] = []
    rum = startRum(config, options =>
      // The test reads the bodies, in place of a POST to the Collector.
      createRum({ ...options, transport: (_path, body) => void bodies.push(body) }),
    )
    await fetch(`${API}/flags`)
    await fetch('https://api.github.com/user')
    await fetch('https://kiln-auth.ember-workbench.dev/health')
    expect(sent.map(({ url, headers }) => [url, headers.has('traceparent')])).toEqual([
      [`${API}/flags`, true],
      ['https://api.github.com/user', false],
      ['https://kiln-auth.ember-workbench.dev/health', false],
    ])
    rum!.flush()
    const all = bodies.join('\n')
    expect(all).toContain('page_view')
    expect(all).not.toContain('session.id')
    expect(all).not.toContain('benchdog.anonymous_id')
    // The spans need analytics consent: none goes out in the cookieless mode.
    expect(all).not.toContain('resourceSpans')
  })
})
