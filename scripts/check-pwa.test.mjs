import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  DEMO_STORE_MARK,
  FAKE_HOST_MARK,
  MAX_SCRIPTS_GZIP,
  checkPwa,
  staticShellProblems,
} from './check-pwa.mjs'

const SERVER = 'https://kiln-auth.ember-workbench.dev'
const POLICY = `default-src 'self'; script-src 'self'; connect-src https://api.github.com ${SERVER}`

const MANIFEST = {
  name: 'Kiln',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
}

/** The static shell of board Loading A: the three panes before the scripts run. */
const BOOT_STYLE = '<style id="kiln-boot-style">.kiln-boot{display:flex}</style>'
const BOOT = [
  '<div id="kiln-boot" class="kiln-boot">',
  '<nav aria-label="Kiln"></nav>',
  '<main aria-busy="true"><button type="button" disabled>Refresh</button>',
  '<p role="status">Kiln reads your pull requests from GitHub.</p></main>',
  '<aside aria-label="Inspector" aria-busy="true"></aside>',
  '</div><!-- /kiln-boot -->',
].join('')

const page = (
  head,
  body = '<script type="module" src="/assets/app-1.js"></script>',
  { style = BOOT_STYLE, boot = BOOT } = {},
) =>
  `<!doctype html><html><head><meta charset="utf-8">${head}${style}</head><body>${boot}${body}</body></html>`

const HEAD = `<meta http-equiv="Content-Security-Policy" content="${POLICY}"><link rel="manifest" href="/manifest.webmanifest">`

/** A built PWA in a new folder. Each key of `files` is a path, and each value its text. */
function built(overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kiln-pwa-'))
  const files = {
    'index.html': page(HEAD),
    'assets/app-1.js': 'console.log(1)',
    'manifest.webmanifest': JSON.stringify(MANIFEST),
    'icons/icon-192.png': 'png',
    'sw.js': 'self.addEventListener("fetch", () => {})',
    'kiln-shell.json': JSON.stringify({
      version: 'v1',
      shell: ['/', '/assets/app-1.js', '/icons/icon-192.png', '/manifest.webmanifest'],
    }),
    ...overrides,
  }
  for (const [path, text] of Object.entries(files)) {
    if (text === null) continue
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  return { dir, done: () => rmSync(dir, { recursive: true, force: true }) }
}

function problemsOf(overrides) {
  const { dir, done } = built(overrides)
  try {
    return checkPwa(dir, SERVER)
  } finally {
    done()
  }
}

test('a good build has no problem (FR-4, NFR-4, NFR-8)', () => {
  assert.deepEqual(problemsOf({}), [])
})

test("the policy must allow scripts of 'self' only (NFR-4)", () => {
  const head = HEAD.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
  assert.deepEqual(problemsOf({ 'index.html': page(head) }), [
    "index.html: script-src is 'self' 'unsafe-inline', not 'self'",
  ])
})

test('connect-src must have only GitHub and the server (NFR-4)', () => {
  const head = HEAD.replace(SERVER, `${SERVER} https://evil.example`)
  assert.deepEqual(problemsOf({ 'index.html': page(head) }), [
    `index.html: connect-src is https://api.github.com ${SERVER} https://evil.example, not https://api.github.com ${SERVER}`,
  ])
})

test('connect-src must have the tracker server when the build sets it (Kiln Railway plan R1)', () => {
  const TRACKER = 'https://kiln-api.ember-workbench.dev'
  const SOCKET = 'wss://kiln-api.ember-workbench.dev'
  const { dir, done } = built({
    'index.html': page(HEAD.replace(SERVER, `${SERVER} ${TRACKER} ${SOCKET}`)),
  })
  try {
    assert.deepEqual(checkPwa(dir, SERVER, '/', TRACKER), [])
  } finally {
    done()
  }
  assert.deepEqual(
    (() => {
      const { dir, done } = built({})
      try {
        return checkPwa(dir, SERVER, '/', TRACKER)
      } finally {
        done()
      }
    })(),
    [
      `index.html: connect-src is https://api.github.com ${SERVER}, not https://api.github.com ${SERVER} ${TRACKER} ${SOCKET}`,
    ],
  )
})

test('connect-src must have the Collector of Benchdog Observe when the build sets it', () => {
  const TRACKER = 'https://kiln-api.ember-workbench.dev'
  const SOCKET = 'wss://kiln-api.ember-workbench.dev'
  const OTLP = 'https://otel.ember-workbench.dev'
  const head = HEAD.replace(SERVER, `${SERVER} ${TRACKER} ${SOCKET} ${OTLP}`)
  const { dir, done } = built({ 'index.html': page(head) })
  try {
    assert.deepEqual(checkPwa(dir, SERVER, '/', TRACKER, OTLP), [])
    assert.deepEqual(checkPwa(dir, SERVER, '/', TRACKER), [
      `index.html: connect-src is https://api.github.com ${SERVER} ${TRACKER} ${SOCKET} ${OTLP}, not https://api.github.com ${SERVER} ${TRACKER} ${SOCKET}`,
    ])
  } finally {
    done()
  }
})

test('a page with no policy is refused', () => {
  assert.deepEqual(
    problemsOf({ 'index.html': page('<link rel="manifest" href="/manifest.webmanifest">') }),
    ['index.html: no Content-Security-Policy meta tag'],
  )
})

test('an inline script would not run under the policy', () => {
  const body = '<script>window.x = 1</script><script type="module" src="/assets/app-1.js"></script>'
  assert.deepEqual(problemsOf({ 'index.html': page(HEAD, body) }), [
    'index.html: an inline script, which the policy blocks',
  ])
})

test('the manifest, its icons and the service worker must be there (FR-4)', () => {
  assert.deepEqual(problemsOf({ 'sw.js': null, 'icons/icon-192.png': null }), [
    'manifest.webmanifest: no file icons/icon-192.png',
    'no sw.js',
    'kiln-shell.json: /icons/icon-192.png is not in the build',
  ])
})

test('the shell has no file of /docs/ and no other origin (NFR-8)', () => {
  const shell = JSON.stringify({
    version: 'v1',
    shell: ['/', '/assets/app-1.js', '/docs/index.html', 'https://api.github.com/graphql'],
  })
  assert.deepEqual(problemsOf({ 'kiln-shell.json': shell, 'docs/index.html': 'kb' }), [
    'kiln-shell.json: /docs/index.html is under /docs/',
    'kiln-shell.json: https://api.github.com/graphql is not a path of the site',
  ])
})

test('no script of the build has the code of FakeHost, the host of the tests and stories', () => {
  const script = 'throw new Error(`FakeHost: no answer for ${r} (account ${n})`)'
  assert.deepEqual(problemsOf({ 'assets/app-1.js': script }), [
    'assets/app-1.js: the code of FakeHost, which only the tests and the stories use',
  ])
})

test('no script of the build has the code of DemoStore, the store of the site demo (TP-9)', () => {
  const script = "throw new Error('This demo store has no Operate answer')"
  assert.deepEqual(problemsOf({ 'assets/app-1.js': script }), [
    'assets/app-1.js: the code of DemoStore, which only the site demo uses',
  ])
})

// The marks are texts of the sources. If a source changes its text, the check finds nothing, so
// these tests read the sources.
test('the marks of the check are in the sources of FakeHost and DemoStore', () => {
  const source = name =>
    readFileSync(new URL(`../packages/host/src/${name}`, import.meta.url), 'utf8')
  assert.ok(source('fake-host.ts').includes(FAKE_HOST_MARK))
  assert.ok(source('demo-store.ts').includes(DEMO_STORE_MARK))
})

/** The same build under the base /kiln/, as pages.yml builds it for GitHub Pages. */
const KILN = {
  'index.html': page(
    `<meta name="kiln/config/environment" content="${encodeURIComponent(JSON.stringify({ rootURL: '/kiln/' }))}">${HEAD.replace('/manifest', '/kiln/manifest')}`,
    '<script type="module" src="/kiln/assets/app-1.js"></script>',
  ),
  'manifest.webmanifest': JSON.stringify({
    ...MANIFEST,
    start_url: '/kiln/',
    scope: '/kiln/',
    icons: [{ src: '/kiln/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
  }),
  'kiln-shell.json': JSON.stringify({
    version: 'v1',
    shell: ['/kiln/', '/kiln/assets/app-1.js', '/kiln/icons/icon-192.png'],
  }),
}

function problemsUnder(base, overrides) {
  const { dir, done } = built({ ...KILN, ...overrides })
  try {
    return checkPwa(dir, SERVER, base)
  } finally {
    done()
  }
}

test('a good build under a base has no problem (FR-4)', () => {
  assert.deepEqual(problemsUnder('/kiln/', {}), [])
})

test('under a base, the page, the manifest and the shell use the base (FR-4)', () => {
  // The build of the root, checked as the build of /kiln/: each path misses the base.
  const { dir, done } = built({
    'index.html': page(
      `<meta name="kiln/config/environment" content="${encodeURIComponent(JSON.stringify({ rootURL: '/' }))}">${HEAD}`,
    ),
  })
  try {
    assert.deepEqual(checkPwa(dir, SERVER, '/kiln/'), [
      'index.html: rootURL is /, not /kiln/',
      'index.html: /manifest.webmanifest is not under /kiln/',
      'index.html: /assets/app-1.js is not under /kiln/',
      'manifest.webmanifest: start_url is /, not /kiln/',
      'manifest.webmanifest: scope is /, not /kiln/',
      'manifest.webmanifest: /icons/icon-192.png is not under /kiln/',
      'kiln-shell.json: / is not under /kiln/',
      'kiln-shell.json: /assets/app-1.js is not under /kiln/',
      'kiln-shell.json: /icons/icon-192.png is not under /kiln/',
      'kiln-shell.json: /manifest.webmanifest is not under /kiln/',
      'kiln-shell.json: no /kiln/assets/app-1.js, so the screen does not open offline',
    ])
  } finally {
    done()
  }
})

test('under a base, the shell has no file of its /docs/ (NFR-8)', () => {
  const shell = JSON.stringify({
    version: 'v1',
    shell: ['/kiln/', '/kiln/assets/app-1.js', '/kiln/docs/index.html'],
  })
  assert.deepEqual(problemsUnder('/kiln/', { 'kiln-shell.json': shell, 'docs/index.html': 'kb' }), [
    'kiln-shell.json: /kiln/docs/index.html is under /kiln/docs/',
  ])
})

test('under a base, the shell has no file of its /guide/', () => {
  const shell = JSON.stringify({
    version: 'v1',
    shell: ['/kiln/', '/kiln/assets/app-1.js', '/kiln/guide/index.html'],
  })
  assert.deepEqual(
    problemsUnder('/kiln/', { 'kiln-shell.json': shell, 'guide/index.html': 'guide' }),
    ['kiln-shell.json: /kiln/guide/index.html is under /kiln/guide/'],
  )
})

test('under a base, a file of the shell must be in the build', () => {
  assert.deepEqual(problemsUnder('/kiln/', { 'icons/icon-192.png': null }), [
    'manifest.webmanifest: no file icons/icon-192.png',
    'kiln-shell.json: /kiln/icons/icon-192.png is not in the build',
  ])
})

/** A script of `bytes` random characters: gzip cannot make it much smaller. */
const randomScript = bytes => {
  let text = ''
  for (let i = 0; i < bytes; i++) text += String.fromCharCode(33 + Math.floor(Math.random() * 90))
  return `console.log(${JSON.stringify(text)})`
}

test('the scripts of the page are 435,639 bytes with gzip or less (rebuild NFR-1)', () => {
  assert.equal(MAX_SCRIPTS_GZIP, 435_639)
  const big = randomScript(560_000)
  const problems = problemsOf({ 'assets/app-1.js': big })

  assert.equal(problems.length, 1)
  assert.match(
    problems[0],
    /^the scripts of the page are [\d,]+ bytes with gzip, more than 435,639 \(NFR-1\)$/,
  )
})

test('the size counts each script of the page, and not the service worker', () => {
  const half = randomScript(300_000)
  const body = [
    '<script type="module" src="/assets/app-1.js"></script>',
    '<link rel="modulepreload" href="/assets/vendor-1.js">',
  ].join('')
  const shell = [
    '/',
    '/assets/app-1.js',
    '/assets/vendor-1.js',
    '/icons/icon-192.png',
    '/manifest.webmanifest',
  ]

  assert.equal(
    problemsOf({
      'index.html': page(HEAD, body),
      'assets/app-1.js': half,
      'assets/vendor-1.js': half,
      'kiln-shell.json': JSON.stringify({ version: 'v1', shell }),
    }).length,
    1,
  )
  assert.deepEqual(problemsOf({ 'sw.js': randomScript(560_000) }), [])
})

test('a lazy script of a route is in the shell, but not in the size of the page', () => {
  const lazy = randomScript(560_000)
  assert.deepEqual(problemsOf({ 'assets/route_plan-1.js': lazy }), [
    'kiln-shell.json: no /assets/route_plan-1.js, so the screen does not open offline',
  ])

  const shell = [
    '/',
    '/assets/app-1.js',
    '/assets/route_plan-1.js',
    '/icons/icon-192.png',
    '/manifest.webmanifest',
  ]
  assert.deepEqual(
    problemsOf({
      'assets/route_plan-1.js': lazy,
      'kiln-shell.json': JSON.stringify({ version: 'v1', shell }),
    }),
    [],
  )
})

test('under a base, a lazy script of a route is in the shell', () => {
  assert.deepEqual(problemsUnder('/kiln/', { 'assets/route_plan-1.js': 'x' }), [
    'kiln-shell.json: no /kiln/assets/route_plan-1.js, so the screen does not open offline',
  ])
})

// Board Loading A (the loading state, work item 1): the three panes show before the JavaScript
// runs. The shell is inline HTML and CSS, with no script and no file to load.
test('the page has the static shell of board Loading A before its scripts', () => {
  assert.deepEqual(staticShellProblems(page(HEAD)), [])
  assert.deepEqual(staticShellProblems(page(HEAD, undefined, { boot: '' })), [
    'index.html: no static shell (#kiln-boot) before the first script',
  ])
  const late = page(HEAD, `<script src="/assets/app-1.js"></script>${BOOT}`, { boot: '' })
  assert.deepEqual(staticShellProblems(late), [
    'index.html: no static shell (#kiln-boot) before the first script',
  ])
})

test('the static shell has the three panes, the disabled Refresh and the status', () => {
  const boot = BOOT.replace('<aside aria-label="Inspector" aria-busy="true"></aside>', '')
    .replace(' disabled', '')
    .replace('Kiln reads your pull requests from GitHub.', '')
  assert.deepEqual(staticShellProblems(page(HEAD, undefined, { boot })), [
    'index.html: the static shell has no inspector (<aside aria-label="Inspector">)',
    'index.html: the static shell has no disabled Refresh button',
    'index.html: the static shell has no status "Kiln reads your pull requests from GitHub."',
  ])
})

test('the static shell runs no script and loads no file, so it shows at once', () => {
  const boot = BOOT.replace('</main>', '<img src="/icons/kiln.svg"><script>1</script></main>')
  const style = BOOT_STYLE.replace(
    '.kiln-boot{display:flex}',
    "@font-face{font-family:Inter;src:url(/a.woff2)}@import 'x.css';",
  )
  assert.deepEqual(staticShellProblems(page(HEAD, undefined, { boot, style })), [
    'index.html: the static shell has a script',
    'index.html: the static shell loads a file (src=)',
    'index.html: the style of the static shell loads a file (url()',
    'index.html: the style of the static shell loads a file (@import)',
    'index.html: the style of the static shell loads a file (@font-face)',
  ])
  assert.deepEqual(staticShellProblems(page(HEAD, undefined, { style: '' })), [
    'index.html: no inline style of the static shell (<style id="kiln-boot-style">)',
  ])
})

test('the check of the build includes the check of the static shell', () => {
  assert.deepEqual(problemsOf({ 'index.html': page(HEAD, undefined, { boot: '' }) }), [
    'index.html: no static shell (#kiln-boot) before the first script',
  ])
})
