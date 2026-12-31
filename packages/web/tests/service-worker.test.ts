import { describe, expect, it } from 'vitest'
import { installServiceWorker, SKIP_WAITING, type WorkerScope } from '@kiln/web/build'

const ORIGIN = 'https://kiln.ember-workbench.dev'
const SHELL = ['/', '/assets/app-3f2a.js', '/manifest.webmanifest']

class FakeCache {
  readonly entries = new Map<string, Response>()
  async addAll(urls: string[]) {
    for (const url of urls) this.entries.set(url, new Response(`shell ${url}`))
  }
  async match(request: Request) {
    return this.entries.get(new URL(request.url).pathname)?.clone()
  }
}

class FakeCaches {
  readonly stores = new Map<string, FakeCache>()
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache())
    return this.stores.get(name)!
  }
  async keys() {
    return [...this.stores.keys()]
  }
  async delete(name: string) {
    return this.stores.delete(name)
  }
}

/** An event of the worker: `waitUntil` and `respondWith` keep their promises. */
class WorkerEvent extends Event {
  readonly waits: Promise<unknown>[] = []
  response: Promise<Response> | null = null
  constructor(
    type: string,
    readonly request?: Request,
    readonly data?: unknown,
  ) {
    super(type)
  }
  waitUntil(promise: Promise<unknown>) {
    this.waits.push(promise)
  }
  respondWith(response: Promise<Response>) {
    this.response = response
  }
}

function worker(version = 'v1', shell = SHELL) {
  const caches = new FakeCaches()
  const scope = Object.assign(new EventTarget(), {
    caches: caches as unknown as CacheStorage,
    location: { origin: ORIGIN },
    skipped: 0,
    claimed: 0,
    skipWaiting: async () => void scope.skipped++,
    clients: { claim: async () => void scope.claimed++ },
  })
  installServiceWorker(scope as unknown as WorkerScope, { version, shell })
  const send = async (type: string, request?: Request, data?: unknown) => {
    const event = new WorkerEvent(type, request, data)
    scope.dispatchEvent(event)
    await Promise.all(event.waits)
    return event
  }
  return { caches, scope, send }
}

const get = (path: string, mode: RequestMode = 'no-cors') =>
  new Request(path.startsWith('http') ? path : `${ORIGIN}${path}`, { mode })

describe('the service worker of the PWA (FR-4, NFR-4, NFR-8)', () => {
  it('caches the files of the shell at install, and waits for the user', async () => {
    const { caches, scope, send } = worker()

    await send('install')

    expect([...caches.stores.keys()]).toEqual(['kiln-shell-v1'])
    expect([...caches.stores.get('kiln-shell-v1')!.entries.keys()]).toEqual(SHELL)
    expect(scope.skipped).toBe(0)
  })

  it('serves the shell from the cache, and the page for a navigation with a query', async () => {
    const { send } = worker()
    await send('install')

    const asset = await send('fetch', get('/assets/app-3f2a.js'))
    const callback = await send('fetch', new Request(`${ORIGIN}/?code=c0de&state=s`))

    expect(await (await asset.response!).text()).toBe('shell /assets/app-3f2a.js')
    expect(await (await callback.response!).text()).toBe('shell /')
  })

  // The loading state (work item 5): a repeat visit and the start of the installed PWA show the
  // static shell of board Loading A with no network.
  it('with no network, the start of the PWA gets the page with its static shell and the scripts', async () => {
    const { send } = worker('v1', ['/kiln/app/', '/kiln/app/assets/app-3f2a.js'])
    await send('install')
    const fetched: string[] = []
    const online = globalThis.fetch
    globalThis.fetch = async input => {
      fetched.push(String(input instanceof Request ? input.url : input))
      throw new TypeError('Failed to fetch')
    }
    try {
      const start = await send('fetch', get('/kiln/app/'))
      const page = await send('fetch', get('/kiln/app/index.html'))
      const script = await send('fetch', get('/kiln/app/assets/app-3f2a.js'))

      expect(await (await start.response!).text()).toBe('shell /kiln/app/')
      expect(await (await page.response!).text()).toBe('shell /kiln/app/')
      expect(await (await script.response!).text()).toBe('shell /kiln/app/assets/app-3f2a.js')
      expect(fetched).toEqual([])
    } finally {
      globalThis.fetch = online
    }
  })

  it('never answers a call to GitHub, to the server or to /docs/', async () => {
    const { send } = worker()
    await send('install')

    for (const url of [
      'https://api.github.com/graphql',
      // A path of the shell on another origin: only the origin check keeps it out.
      'https://kiln-auth.ember-workbench.dev/',
      'https://api.github.com/assets/app-3f2a.js',
      'https://kiln-auth.ember-workbench.dev/auth/refresh',
      `${ORIGIN}/docs/index.html`,
      `${ORIGIN}/assets/not-in-the-shell.js`,
    ]) {
      expect((await send('fetch', get(url))).response, url).toBeNull()
    }
  })

  it('never answers or caches a page or a file of the guide at /kiln/guide/', async () => {
    const { caches, send } = worker('v1', ['/kiln/', '/kiln/assets/app-3f2a.js'])
    await send('install')

    for (const path of [
      '/kiln/guide/',
      '/kiln/guide/install',
      '/kiln/guide/assets/app-91bc.js',
      '/kiln/guide/index.html',
    ]) {
      expect((await send('fetch', get(path))).response, path).toBeNull()
    }
    const cached = [...caches.stores.values()].flatMap(cache => [...cache.entries.keys()])
    expect(cached.filter(url => url.startsWith('/kiln/guide/'))).toEqual([])
  })

  it('answers only GET', async () => {
    const { send } = worker()
    await send('install')

    const post = await send('fetch', new Request(`${ORIGIN}/`, { method: 'POST', body: 'x' }))

    expect(post.response).toBeNull()
  })

  it('a new version deletes the caches of the old ones when it starts', async () => {
    const old = worker('v1')
    await old.send('install')
    const next = worker('v2')
    next.caches.stores.set('kiln-shell-v1', old.caches.stores.get('kiln-shell-v1')!)
    next.caches.stores.set('other-app', new FakeCache())
    await next.send('install')

    await next.send('activate')

    expect([...next.caches.stores.keys()].sort()).toEqual(['kiln-shell-v2', 'other-app'])
    expect(next.scope.claimed).toBe(1)
  })

  it('takes over when the page asks, after the user clicks Reload', async () => {
    const { scope, send } = worker()

    await send('message', undefined, 'something else')
    expect(scope.skipped).toBe(0)

    await send('message', undefined, SKIP_WAITING)
    expect(scope.skipped).toBe(1)
  })
})
