// The build of the PWA (FR-4, NFR-4, NFR-8): the policy, the manifest and the list of the shell
// files that the service worker caches. app/vite-pwa.mjs uses these at build time. GitHub Pages
// sends no headers that a repo sets, so the policy is a meta tag.
// https://developer.mozilla.org/docs/Web/HTTP/Headers/Content-Security-Policy
// https://developer.mozilla.org/docs/Web/Manifest
import { serverUrl } from './server.ts'

export const GITHUB_API = 'https://api.github.com'

/**
 * The path of the site under which the PWA is served: `/` by default, `/kiln/` on GitHub Pages
 * (`KILN_BASE` in pages.yml). It always ends with a slash. The desktop build keeps `/`.
 */
export function basePath(value: string | undefined): string {
  if (value === undefined || value === '') return '/'
  if (!value.startsWith('/') || value.startsWith('//'))
    throw new Error(`KILN_BASE must start with /, not ${value}`)
  return value.endsWith('/') ? value : `${value}/`
}

/**
 * The origins of `connect-src`: GitHub, the auth server and, when set, the tracker server and
 * the OTel Collector of Benchdog Observe. The tracker server has its `wss` origin too, for the
 * team room: an `https` source does not match a `wss` URL (https://www.w3.org/TR/CSP3/#match-schemes).
 */
function connectOrigins(
  server: string,
  trackerServer: string | null,
  otlpEndpoint: string | null,
): string[] {
  const originOf = (url: string) => new URL(serverUrl(url)).origin
  const tracker = trackerServer === null ? [] : [originOf(trackerServer)]
  const collector = otlpEndpoint === null ? [] : [originOf(otlpEndpoint)]
  const sockets = tracker.map(origin => origin.replace(/^https:/, 'wss:'))
  return [GITHUB_API, ...new Set([originOf(server), ...tracker, ...sockets, ...collector])]
}

/**
 * The policy of the PWA. Scripts come from the Kiln origin only, and the page connects only to
 * GitHub, the auth server, the tracker server (`KILN_TRACKER_SERVER`) and the Collector
 * (`KILN_OTLP_ENDPOINT`), when the build sets them. Styles allow inline attributes: the
 * components set sizes with them.
 */
export function contentSecurityPolicy(
  server: string,
  trackerServer: string | null = null,
  otlpEndpoint: string | null = null,
): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    `connect-src ${connectOrigins(server, trackerServer, otlpEndpoint).join(' ')}`,
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ')
}

export interface ManifestIcon {
  src: string
  sizes: string
  type: string
  purpose?: string
}

export interface WebManifest {
  name: string
  short_name: string
  description: string
  start_url: string
  scope: string
  display: 'standalone'
  background_color: string
  theme_color: string
  icons: ManifestIcon[]
}

export const THEME_COLOR = '#ffffff'

/** The manifest. The app installs at the base, and its icons are under it. */
export function webManifest(base = '/'): WebManifest {
  return {
    name: 'Kiln',
    short_name: 'Kiln',
    description: 'Review stacks of GitHub pull requests.',
    start_url: base,
    scope: base,
    display: 'standalone',
    background_color: THEME_COLOR,
    theme_color: THEME_COLOR,
    icons: [
      { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
      { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
      {
        src: `${base}icons/icon-maskable-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  }
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

/** The tags of the PWA for the head of index.html. The policy comes before each script. */
export function pwaHead(
  server: string,
  base = '/',
  trackerServer: string | null = null,
  otlpEndpoint: string | null = null,
): string {
  const policy = contentSecurityPolicy(server, trackerServer, otlpEndpoint)
  return [
    `<meta http-equiv="Content-Security-Policy" content="${escape(policy)}">`,
    `<link rel="manifest" href="${base}manifest.webmanifest">`,
    `<meta name="theme-color" content="${THEME_COLOR}">`,
    `<link rel="apple-touch-icon" href="${base}icons/apple-touch-icon.png">`,
  ].join('\n')
}

const SHELL = [
  /^index\.html$/,
  /^assets\/[^/]+\.(js|css|woff2?)$/,
  /^manifest\.webmanifest$/,
  /^icons\/[^/]+\.(png|svg)$/,
]

/**
 * The files of the shell, as paths of the site under the base: the page, its assets, the
 * manifest and the icons. Never the `docs/` of the base, the tests or the worker itself (FR-4,
 * NFR-8).
 */
export function shellFiles(builtFiles: string[], base = '/'): string[] {
  return [...new Set(builtFiles)]
    .filter(file => SHELL.some(pattern => pattern.test(file)))
    .map(file => (file === 'index.html' ? base : `${base}${file}`))
    .sort()
}

/**
 * A version of the shell. The asset names have a hash of their content, so it changes with them.
 * `page` is the text of index.html: its static shell (board Loading A) is inline, so a change of
 * the page alone also gives a new version.
 */
export function shellVersion(shell: string[], page = ''): string {
  // cyrb53, a 53-bit string hash with no dependency.
  const text = page === '' ? shell.join('\n') : `${shell.join('\n')}\n${page}`
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}
