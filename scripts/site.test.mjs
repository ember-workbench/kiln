// The site at https://ember-workbench.dev/kiln/ (scripts/site.mjs): the page of the site, the demo, the
// stories, the knowledge base and the PWA, each in its own folder. And the worker that retires
// the service worker of the PWA from the time when the PWA was at /kiln/ (docs/site/sw.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { PARTS, buildSite, checkSite } from './site.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** Writes the files of a map under a new temp folder, and returns the folder. */
function folder(files) {
  const dir = mkdtempSync(join(tmpdir(), 'kiln-site-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  return dir
}

const PAGE = `<!doctype html><html><head><link rel="stylesheet" href="workbench-landing.css"><link rel="stylesheet" href="site.css"></head><body>
<!-- workbench-header: written by scripts/workbench-footer/footer.mjs; do not edit -->
<!-- /workbench-header --><div class="wb-page"><header class="top">
<h1>See it here</h1><div class="stage"></div><a href="./">Kiln</a>
<a href="app/">Open Kiln</a><a href="guide/">Guide</a><a href="stories/">Stories</a><a href="docs/index.html">Docs</a>
<a href="https://github.com/joegaudet/kiln">GitHub</a><a href="#demo">Demo</a></header></div>
<!-- workbench-footer: written by scripts/workbench-footer/footer.mjs; do not edit -->
<!-- /workbench-footer --></body></html>`

/** A repo with each part of the site, built. */
function repo(page = PAGE) {
  return folder({
    'docs/site/index.html': page,
    'docs/site/site.css': 'body {}',
    'docs/site/workbench-landing.css': 'body {}',
    'docs/site/sw.js': '// retire',
    'app/dist/index.html': 'app',
    'app/dist-demo/index.html': 'demo',
    'docs-app/dist/index.html': 'guide',
    'app/dist-jig/index.html': 'stories',
    'docs/index.html': 'knowledge base',
    'docs/prd/index.html': 'plans',
    'docs/adr/index.html': 'decisions',
    'docs/one-pagers/index.html': 'one-pagers',
  })
}

test('the site puts the page at the root, and the app, the demo, the guide, the stories and the docs in their folders', () => {
  assert.deepEqual(
    PARTS.map(([to]) => to),
    [
      '',
      'app',
      'demo',
      'guide',
      'stories',
      'docs/index.html',
      'docs/prd',
      'docs/adr',
      'docs/one-pagers',
    ],
  )
  const root = repo()
  const out = join(root, 'dist-site')
  buildSite(root, out)

  for (const [path, text] of [
    ['index.html', PAGE],
    ['sw.js', '// retire'],
    ['app/index.html', 'app'],
    ['demo/index.html', 'demo'],
    ['guide/index.html', 'guide'],
    ['stories/index.html', 'stories'],
    ['docs/index.html', 'knowledge base'],
    ['docs/prd/index.html', 'plans'],
  ])
    assert.equal(readFileSync(join(out, path), 'utf8'), text, path)
  assert.deepEqual(checkSite(out), [])
})

test('the build names a part that is not built, and how to build it', () => {
  const out = join(folder({}), 'dist-site')
  assert.throws(() => buildSite(folder({}), out), /docs\/site: not there\. The page of the site/)
  assert.throws(
    () => buildSite(folder({ 'docs/site/index.html': PAGE }), out),
    /app\/dist: not there\. Run KILN_BASE=\/kiln\/app\/ pnpm build/,
  )
})

test('the check names each link of the page that goes to no file of the site', () => {
  const root = repo(PAGE.replace('href="stories/"', 'href="stories/missing.html"'))
  const out = join(root, 'dist-site')
  buildSite(root, out)

  assert.deepEqual(checkSite(out), ['index.html: stories/missing.html goes to no file of the site'])
})

test('the check names each part of the brand that the page does not have', () => {
  const root = repo(PAGE.replace('class="stage"', 'class="picture"'))
  const out = join(root, 'dist-site')
  buildSite(root, out)

  assert.deepEqual(checkSite(out), ['index.html: no drawn example app (.stage)'])
})

test('the check needs the worker that retires the PWA of /kiln/', () => {
  const root = repo()
  const out = join(root, 'dist-site')
  buildSite(root, out)
  writeFileSync(join(out, 'sw.js'), '')

  assert.deepEqual(checkSite(out), ['sw.js: empty; it retires the service worker of /kiln/'])
})

/**
 * Runs docs/site/sw.js in a fake worker scope: the scope /kiln/, a cache of the old shell (with
 * the page at /kiln/), a cache of the app at /kiln/app/, and one open page.
 */
function retireWorker() {
  const listeners = {}
  const log = []
  const caches = new Map([
    [
      'kiln-shell-old',
      ['https://ember-workbench.dev/kiln/', 'https://ember-workbench.dev/kiln/assets/a.js'],
    ],
    [
      'kiln-shell-app',
      ['https://ember-workbench.dev/kiln/app/', 'https://ember-workbench.dev/kiln/app/b.js'],
    ],
    ['other', ['https://ember-workbench.dev/kiln/']],
  ])
  const self = {
    registration: {
      scope: 'https://ember-workbench.dev/kiln/',
      unregister: async () => log.push('unregister'),
    },
    skipWaiting: async () => log.push('skipWaiting'),
    clients: {
      matchAll: async options => {
        log.push(`matchAll ${options?.type}`)
        return [
          {
            url: 'https://ember-workbench.dev/kiln/',
            navigate: async url => log.push(`navigate ${url}`),
          },
        ]
      },
    },
    addEventListener: (type, listener) => (listeners[type] = listener),
  }
  const cacheStorage = {
    keys: async () => [...caches.keys()],
    open: async key => ({
      match: async url => (caches.get(key).includes(String(url)) ? {} : undefined),
    }),
    delete: async key => log.push(`delete ${key}`) && caches.delete(key),
  }
  vm.runInNewContext(readFileSync(join(ROOT, 'docs/site/sw.js'), 'utf8'), {
    self,
    caches: cacheStorage,
    URL,
  })
  return { listeners, log, caches }
}

test('the worker at /kiln/sw.js takes the place of the old worker at once', async () => {
  const { listeners, log } = retireWorker()
  listeners.install({})
  assert.deepEqual(log, ['skipWaiting'])
})

test('the worker deletes the old shell, keeps the cache of the app, unregisters and loads each page again', async () => {
  const { listeners, log, caches } = retireWorker()
  let done
  listeners.activate({ waitUntil: promise => (done = promise) })
  await done

  assert.deepEqual(log, [
    'delete kiln-shell-old',
    'unregister',
    'matchAll window',
    'navigate https://ember-workbench.dev/kiln/',
  ])
  assert.deepEqual([...caches.keys()], ['kiln-shell-app', 'other'])
})
