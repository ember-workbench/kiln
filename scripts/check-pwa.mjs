#!/usr/bin/env node
// `node scripts/check-pwa.mjs app/dist`: checks the PWA that `pnpm build` made (FR-4, NFR-4,
// NFR-8). The page has the policy: scripts of 'self' only, and connect-src with GitHub, the
// server, the tracker server (`KILN_TRACKER_SERVER`) and the OTel Collector of Benchdog
// Observe (`KILN_OTLP_ENDPOINT`), when the build sets them, only. The page has no inline script,
// which the policy would block. The manifest, its icons and the service worker are there, and
// the shell lists each script of assets/ (the split routes too, for offline) and only files of
// the build, never /docs/, never /guide/ and never another origin. No script has the code of
// FakeHost or of the DemoStore of the site demo: the stories and their data stay out of the app.
//
// `KILN_BASE` is the path of the site that the build is for (`/kiln/` on GitHub Pages). Each path
// of the page, of the manifest and of the shell must be under it, and the rootURL of the config
// must be it.
//
// The scripts that the page loads are 435,639 bytes with gzip or less (rebuild NFR-1): 385,639
// bytes at the start of the rebuild, and 50 KB more at most.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

/** A text of FakeHost (packages/host/src/fake-host.ts) that the minifier keeps. */
export const FAKE_HOST_MARK = 'FakeHost: no answer for'
/** A text of DemoStore (packages/host/src/demo-store.ts) that the minifier keeps. */
export const DEMO_STORE_MARK = 'This demo store has no Operate answer'

/** The size limit of the scripts of the page, in bytes with gzip (rebuild NFR-1). */
export const MAX_SCRIPTS_GZIP = 435_639

export const HOSTED_SERVER = 'https://kiln-auth.ember-workbench.dev'
const GITHUB_API = 'https://api.github.com'

const policyOf = html =>
  /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/i
    .exec(html)?.[1]
    .replace(/&#39;|&apos;/g, "'")

/** The rootURL in the config meta tag of the page, or undefined with no tag. */
const rootUrlOf = html => {
  const content = /<meta name="kiln\/config\/environment" content="([^"]*)"/i.exec(html)?.[1]
  return content === undefined ? undefined : JSON.parse(decodeURIComponent(content)).rootURL
}

/** The paths of the site that the script and link tags of the page load, in order. */
const pathsOf = html =>
  [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]*)"/gi)]
    .map(([, url]) => url)
    .filter(url => url.startsWith('/') && !url.startsWith('//'))

const directives = policy =>
  new Map(
    policy
      .split(';')
      .map(part => part.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...values]) => [name, values.join(' ')]),
  )

/** The status of the static shell: a screen reader hears it while the page loads. */
export const BOOT_STATUS = 'Kiln reads your pull requests from GitHub.'

/**
 * The problems of the static shell of the page (board Loading A): inline HTML and CSS of the
 * three panes before the first script, so the panes show before the JavaScript runs. The shell
 * runs no script and loads no file: no image, no style sheet and no web font.
 */
export function staticShellProblems(html) {
  const problems = []
  const start = html.search(/<div\b[^>]*\bid="kiln-boot"/i)
  const body = html.search(/<body\b/i)
  const firstScript = body === -1 ? -1 : html.indexOf('<script', body)
  const end = html.indexOf('<!-- /kiln-boot -->')
  if (start === -1 || end === -1 || (firstScript !== -1 && start > firstScript))
    return ['index.html: no static shell (#kiln-boot) before the first script']
  const boot = html.slice(start, end)
  if (!/<nav\b/i.test(boot)) problems.push('index.html: the static shell has no sidebar (<nav>)')
  if (!/<main\b[^>]*aria-busy="true"/i.test(boot))
    problems.push('index.html: the static shell has no busy centre pane (<main aria-busy="true">)')
  if (!/<aside\b[^>]*aria-label="Inspector"/i.test(boot))
    problems.push('index.html: the static shell has no inspector (<aside aria-label="Inspector">)')
  if (!/<button\b[^>]*\bdisabled\b[^>]*>\s*Refresh\s*</i.test(boot))
    problems.push('index.html: the static shell has no disabled Refresh button')
  if (!new RegExp(`role="status"[^>]*>\\s*${BOOT_STATUS.replace('.', '\\.')}`).test(boot))
    problems.push(`index.html: the static shell has no status "${BOOT_STATUS}"`)
  if (/<script\b/i.test(boot)) problems.push('index.html: the static shell has a script')
  for (const load of ['src=', 'href='])
    if (boot.includes(load)) problems.push(`index.html: the static shell loads a file (${load})`)
  const style = /<style\b[^>]*\bid="kiln-boot-style"[^>]*>([\s\S]*?)<\/style>/i.exec(html)?.[1]
  if (style === undefined)
    problems.push('index.html: no inline style of the static shell (<style id="kiln-boot-style">)')
  else
    for (const load of ['url(', '@import', '@font-face'])
      if (style.includes(load))
        problems.push(`index.html: the style of the static shell loads a file (${load})`)
  return problems
}

/** The problems of the PWA in `dir`, one line each. No problem: an empty list. */
export function checkPwa(
  dir,
  server = HOSTED_SERVER,
  base = '/',
  trackerServer = null,
  otlpEndpoint = null,
) {
  const problems = []
  const read = path => readFileSync(join(dir, path), 'utf8')
  const html = read('index.html')

  const policy = policyOf(html)
  if (policy === undefined) problems.push('index.html: no Content-Security-Policy meta tag')
  else {
    const rules = directives(policy)
    const want = {
      'script-src': "'self'",
      'connect-src': [
        GITHUB_API,
        ...new Set([
          ...[server, trackerServer].filter(Boolean).map(url => new URL(url).origin),
          // The WebSocket of the team room: an https source does not match a wss URL.
          ...[trackerServer]
            .filter(Boolean)
            .map(url => new URL(url).origin.replace(/^https:/, 'wss:')),
          ...[otlpEndpoint].filter(Boolean).map(url => new URL(url).origin),
        ]),
      ].join(' '),
    }
    for (const [name, value] of Object.entries(want)) {
      const got = rules.get(name) ?? '(none)'
      if (got !== value) problems.push(`index.html: ${name} is ${got}, not ${value}`)
    }
  }
  problems.push(...staticShellProblems(html))
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))
    if (!/\bsrc=/.test(attrs) && body.trim() !== '')
      problems.push('index.html: an inline script, which the policy blocks')

  const rootURL = rootUrlOf(html)
  if (rootURL !== undefined && rootURL !== base)
    problems.push(`index.html: rootURL is ${rootURL}, not ${base}`)
  for (const url of pathsOf(html))
    if (!url.startsWith(base)) problems.push(`index.html: ${url} is not under ${base}`)

  if (!existsSync(join(dir, 'manifest.webmanifest'))) problems.push('no manifest.webmanifest')
  else {
    const manifest = JSON.parse(read('manifest.webmanifest'))
    for (const key of ['start_url', 'scope'])
      if (manifest[key] !== base)
        problems.push(`manifest.webmanifest: ${key} is ${manifest[key] ?? '(none)'}, not ${base}`)
    for (const { src } of manifest.icons ?? [])
      if (!src.startsWith(base)) problems.push(`manifest.webmanifest: ${src} is not under ${base}`)
      else if (!existsSync(join(dir, src.slice(base.length))))
        problems.push(`manifest.webmanifest: no file ${src.slice(base.length)}`)
  }
  if (!existsSync(join(dir, 'sw.js'))) problems.push('no sw.js')

  const { shell = [] } = JSON.parse(read('kiln-shell.json'))
  for (const url of shell) {
    if (!url.startsWith('/') || url.startsWith('//'))
      problems.push(`kiln-shell.json: ${url} is not a path of the site`)
    else if (!url.startsWith(base)) problems.push(`kiln-shell.json: ${url} is not under ${base}`)
    else if (url.startsWith(`${base}docs/`))
      problems.push(`kiln-shell.json: ${url} is under ${base}docs/`)
    else if (url.startsWith(`${base}guide/`))
      problems.push(`kiln-shell.json: ${url} is under ${base}guide/`)
    else if (!existsSync(join(dir, url === base ? 'index.html' : url.slice(base.length))))
      problems.push(`kiln-shell.json: ${url} is not in the build`)
  }

  const pageScripts = pathsOf(html)
    .filter(url => url.endsWith('.js') && url.startsWith(base))
    .map(url => url.slice(base.length))
    .filter(path => existsSync(join(dir, path)))
  const size = pageScripts.reduce(
    (sum, path) => sum + gzipSync(readFileSync(join(dir, path))).length,
    0,
  )
  if (size > MAX_SCRIPTS_GZIP)
    problems.push(
      `the scripts of the page are ${size.toLocaleString('en')} bytes with gzip, more than ${MAX_SCRIPTS_GZIP.toLocaleString('en')} (NFR-1)`,
    )

  // The page loads a split route when it opens (splitAtRoutes), so its script must be in the shell.
  if (existsSync(join(dir, 'assets')))
    for (const name of readdirSync(join(dir, 'assets'))
      .filter(name => name.endsWith('.js'))
      .sort())
      if (!shell.includes(`${base}assets/${name}`))
        problems.push(
          `kiln-shell.json: no ${base}assets/${name}, so the screen does not open offline`,
        )

  const scripts = readdirSync(dir, { recursive: true }).filter(path => String(path).endsWith('.js'))
  for (const path of scripts.map(String).sort())
    if (read(path).includes(FAKE_HOST_MARK))
      problems.push(`${path}: the code of FakeHost, which only the tests and the stories use`)
    else if (read(path).includes(DEMO_STORE_MARK))
      problems.push(`${path}: the code of DemoStore, which only the site demo uses`)
  return problems
}

function main() {
  const dir = resolve(process.argv[2] ?? 'app/dist')
  // The same rule as basePath of @kiln/web/build: no base is the root, and a base ends with /.
  const base = (process.env.KILN_BASE || '/').replace(/\/?$/, '/')
  const problems = checkPwa(
    dir,
    process.env.KILN_SERVER ?? HOSTED_SERVER,
    base,
    process.env.KILN_TRACKER_SERVER || null,
    process.env.KILN_OTLP_ENDPOINT || null,
  )
  if (problems.length === 0) {
    console.log(`${dir}: ok`)
    return
  }
  console.error(`${dir}: ${problems.length} problems`)
  for (const problem of problems) console.error(`  ${problem}`)
  process.exit(1)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
