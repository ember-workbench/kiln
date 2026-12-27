#!/usr/bin/env node
// The site at https://ember-workbench.dev/kiln/: `pnpm site` builds it to dist-site, and pages.yml
// publishes that folder. Each part has its own folder:
//
//   /kiln/          the page of the site (docs/site, hand-written HTML)
//   /kiln/app/      the PWA (app/dist, built with KILN_BASE=/kiln/app/)
//   /kiln/demo/     the demo on the recorded answers (app/dist-demo)
//   /kiln/guide/    the guide (docs-app/dist), with its own check (scripts/check-guide.mjs)
//   /kiln/stories/  the Jig stories (app/dist-jig)
//   /kiln/docs/     the skillsaw knowledge base: the plan, the ADRs and the one-pager
//
//   node scripts/site.mjs build [out]   copy the parts into out (default dist-site)
//   node scripts/site.mjs check [out]   exit 1 when a link of the page goes to no file
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { dirname, join, normalize, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** [the path in the site, the path in the repo, what is missing when the repo has no file]. */
export const PARTS = [
  ['', 'docs/site', 'The page of the site is hand-written HTML.'],
  ['app', 'app/dist', 'Run KILN_BASE=/kiln/app/ pnpm build.'],
  ['demo', 'app/dist-demo', 'Run pnpm --filter kiln build:demo.'],
  ['guide', 'docs-app/dist', 'Run pnpm --filter docs-app build.'],
  ['stories', 'app/dist-jig', 'Run pnpm --filter kiln build:jig.'],
  ['docs/index.html', 'docs/index.html', 'Run npx @skillsaw/cli tree build.'],
  ['docs/prd', 'docs/prd', 'The plans are skillsaw pages.'],
  ['docs/adr', 'docs/adr', 'The ADRs are skillsaw pages.'],
  ['docs/one-pagers', 'docs/one-pagers', 'The one-pager is a skillsaw page.'],
]

/** Copies each part of the site from the repo at `root` into `out`. */
export function buildSite(root, out) {
  for (const [, from, hint] of PARTS)
    if (!existsSync(join(root, from))) throw new Error(`${from}: not there. ${hint}`)
  rmSync(out, { recursive: true, force: true })
  for (const [to, from] of PARTS) cpSync(join(root, from), join(out, to), { recursive: true })
}

/** The parts of the Workbench brand (ember-workbench/BRAND.md) that the page must have. */
const BRAND = [
  [/<!-- workbench-header/, 'no Workbench header'],
  [/<link rel="stylesheet" href="workbench-landing\.css"/, 'no workbench-landing.css'],
  [/<div class="wb-page"/, 'no page of the Workbench design (.wb-page)'],
  [/<h1[ >]/, 'no headline'],
  [/class="stage"/, 'no drawn example app (.stage)'],
  [/<!-- workbench-footer/, 'no Workbench footer'],
]

/** A link that leaves the site, or stays on the page. */
const OUTSIDE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i

/** The local links and sources of one page, as written. */
function linksOf(html) {
  return [...html.matchAll(/\s(?:href|src)="([^"]*)"/g)]
    .map(match => match[1])
    .filter(link => link !== '' && !OUTSIDE.test(link))
}

/** True when the link from the page goes to a file of the site. */
function reaches(out, page, link) {
  const path = link.split(/[?#]/)[0]
  if (path === '') return true
  let file = normalize(join(dirname(join(out, page)), decodeURIComponent(path)))
  if (relative(out, file).startsWith('..')) return false
  if (path.endsWith('/') || (existsSync(file) && statSync(file).isDirectory()))
    file = join(file, 'index.html')
  return existsSync(file) && statSync(file).isFile()
}

/** The problems of the built site in `out`: the parts, the brand and the links of each page. */
export function checkSite(out) {
  const problems = []
  for (const [to] of PARTS) {
    const path = to === '' || to.endsWith('.html') ? to || 'index.html' : `${to}/index.html`
    if (!existsSync(join(out, path))) problems.push(`${path}: not there`)
  }
  const worker = join(out, 'sw.js')
  if (!existsSync(worker) || readFileSync(worker, 'utf8').trim() === '')
    problems.push('sw.js: empty; it retires the service worker of /kiln/')
  // The pages of the site itself: the HTML files at its root. The parts check their own pages.
  const pages = readdirSync(out).filter(name => name.endsWith('.html'))
  for (const page of pages) {
    const html = readFileSync(join(out, page), 'utf8')
    if (page === 'index.html')
      for (const [pattern, problem] of BRAND)
        if (!pattern.test(html)) problems.push(`${page}: ${problem}`)
    for (const link of new Set(linksOf(html)))
      if (!reaches(out, page, link)) problems.push(`${page}: ${link} goes to no file of the site`)
  }
  return problems
}

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const [command, outArg = 'dist-site'] = process.argv.slice(2)
  const out = resolve(root, outArg)
  if (command === 'build') {
    buildSite(root, out)
    console.log(`site: built ${relative(root, out)}`)
  } else if (command === 'check') {
    const problems = checkSite(out)
    for (const problem of problems) console.error(`site: ${problem}`)
    if (problems.length > 0) process.exit(1)
    console.log(`site: ${relative(root, out)} is ok`)
  } else {
    console.error('usage: node scripts/site.mjs build|check [out]')
    process.exit(2)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
