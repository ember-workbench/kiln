// The service worker of the PWA (FR-4, NFR-4, NFR-8). It caches the files of the shell only. It
// never answers a call to GitHub, to the server, to /docs/ or to /guide/, so no token and no
// GitHub data go into a cache. A new version waits until the user clicks Reload.
// https://developer.mozilla.org/docs/Web/API/Service_Worker_API/Using_Service_Workers

/** The message of the page after a click on Reload. */
export const SKIP_WAITING = 'kiln:skip-waiting'

const PREFIX = 'kiln-shell-'

/** The part of ServiceWorkerGlobalScope that the worker uses. */
export interface WorkerScope extends EventTarget {
  caches: CacheStorage
  location: { origin: string }
  skipWaiting(): Promise<void>
  clients: { claim(): Promise<void> }
}

interface Extendable extends Event {
  waitUntil(promise: Promise<unknown>): void
}

interface FetchLike extends Event {
  request: Request
  respondWith(response: Promise<Response>): void
}

interface MessageLike extends Event {
  data: unknown
}

/** The base path of the page for `<base>index.html` when the shell has the base, else null. */
function pageOf(path: string, files: ReadonlySet<string>): string | null {
  if (!path.endsWith('/index.html')) return null
  const base = path.slice(0, -'index.html'.length)
  return files.has(base) ? base : null
}

export function installServiceWorker(
  scope: WorkerScope,
  { version, shell }: { version: string; shell: string[] },
): void {
  const name = `${PREFIX}${version}`
  const files = new Set(shell)

  scope.addEventListener('install', event => {
    ;(event as Extendable).waitUntil(scope.caches.open(name).then(cache => cache.addAll(shell)))
  })

  scope.addEventListener('activate', event => {
    ;(event as Extendable).waitUntil(
      (async () => {
        const old = (await scope.caches.keys()).filter(
          key => key.startsWith(PREFIX) && key !== name,
        )
        await Promise.all(old.map(key => scope.caches.delete(key)))
        await scope.clients.claim()
      })(),
    )
  })

  scope.addEventListener('message', event => {
    if ((event as MessageLike).data === SKIP_WAITING) void scope.skipWaiting()
  })

  scope.addEventListener('fetch', event => {
    const { request } = event as FetchLike
    const url = new URL(request.url)
    if (request.method !== 'GET' || url.origin !== scope.location.origin) return
    // The page of the shell has two paths: the base, and index.html under it. It holds the static
    // shell of board Loading A, so a start with no network shows the three panes.
    const path = pageOf(url.pathname, files) ?? url.pathname
    if (!files.has(path)) return
    ;(event as FetchLike).respondWith(
      (async () => {
        const cache = await scope.caches.open(name)
        const cached = await cache.match(new Request(`${url.origin}${path}`))
        return cached ?? fetch(request)
      })(),
    )
  })
}
