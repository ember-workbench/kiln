// The engine in a host app: the host mounts it at /kiln, beside a rail and under a header. It checks
// the place of Kiln, its links, the color schemes, the end of the session, a phone, and that the
// styles stay in the engine. Then it opens each page with the data of the demo of the site.
//
//   pnpm --filter kiln-engine-host test
//
// Run `pnpm build` first. It uses the Chrome of the computer. It stops at the first failed step.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const BASE = 'http://localhost:4919'
const WIDTH = 1440
const HEIGHT = 900
const HEADER = 48
const RAIL = 60

const PR = 'pr/joegaudet/ember-lattice/224'
const PLAN = 'plan/joegaudet/harnessed/prd/2026-12-01-playwright-driver'

/**
 * Each page. The ids are of the demo. shortcut: the issue pages have no team, because the demo has no
 * WebSocket; give the host a Dovetail server when a fault shows only with the document of a team.
 */
const PAGES = [
  '',
  '?view=cards',
  '?view=graph',
  '?list=inbox',
  '?list=review-requests',
  `${PR}/conversation`,
  `${PR}/files`,
  `${PR}/checks`,
  `${PR}/commits`,
  `${PR}/documents`,
  `${PR}/polish`,
  'pr/joegaudet/harnessed/144/polish/3',
  'stack/joegaudet/ember-lattice/12',
  'plans',
  PLAN,
  'repo/joegaudet/harnessed/insights',
  'stick',
  'stick/joegaudet/harnessed/2026-12-01-playwright-driver',
  'operate',
  'issues',
  'issues/stick',
  'issues/planning',
  'issues/settings',
  'insights/cycles',
  'insights/estimates',
  'settings/white-label',
  'settings/connections',
]

/** What the demo does not have: a team livery, and the short first read of the list. */
const EXPECTED = /The team has no livery|no answer for KilnFirstList/

/** Waits until `read` gives a true value. */
async function until(what, read) {
  const end = Date.now() + 15_000
  for (;;) {
    const value = await Promise.resolve(read()).catch(() => null)
    if (value) return value
    if (Date.now() > end) throw new Error(`Timeout: ${what}`)
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

/** A strict policy of a host app. Kiln must work with no more than this. */
const POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://avatars.githubusercontent.com",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

const problems = []
async function open(options = {}) {
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    ...options,
  })
  context.setDefaultTimeout(15_000)
  const page = await context.newPage()
  page.on('console', message => {
    if (/Content Security Policy/.test(message.text())) problems.push(message.text())
  })
  page.on('pageerror', error => problems.push(`${page.url()}: ${error.message}`))
  page.on('response', answer => {
    if (answer.status() >= 400) problems.push(`HTTP ${answer.status()} ${answer.url()}`)
  })
  // Each request of Kiln goes through the `fetch` of the host, so the network has only the files.
  page.on('request', request => {
    if (!/^(http:\/\/localhost:4919\/|data:|blob:)/.test(request.url()))
      problems.push(`A request to ${request.url()}`)
  })
  return page
}

/** Each style and each token of the host and of its elements. */
const looks = page =>
  page.evaluate(() => {
    const look = element => {
      const style = getComputedStyle(element)
      return Object.fromEntries([...style].map(name => [name, style.getPropertyValue(name)]))
    }
    const elements = document.querySelectorAll(
      'body, .host-header, .host-header *, #probe, #probe *',
    )
    const html = document.documentElement
    const all = { ...html.dataset, class: html.className, title: document.title }
    for (const [i, element] of [...elements].entries())
      all[`${i} ${element.tagName}`] = look(element)
    // The height of the page changes with its content.
    for (const name of ['height', 'block-size', 'perspective-origin', 'transform-origin'])
      delete all['0 BODY'][name]
    const style = getComputedStyle(html)
    for (const name of [
      'color',
      'background-color',
      'font-family',
      'color-scheme',
      '--primary',
      '--fw-accent',
    ])
      all[`html ${name}`] = style.getPropertyValue(name)
    // A font is for the full page. So a font with a usual name changes the text of the host.
    all.fonts = [...document.fonts].map(font => font.family).filter(name => !/^"?Kiln /.test(name))
    return all
  })

const token = (locator, name) =>
  locator.evaluate((e, n) => getComputedStyle(e).getPropertyValue(n).trim(), name)
const calls = page => page.evaluate(() => globalThis.kilnCalls)

/** Waits until each request of Kiln has its answer, and no new one starts. */
async function quiet(page) {
  let made = -1
  await until('the answers', async () => {
    const all = await calls(page)
    const same = all.length === made && all.every(call => call.status)
    made = all.length
    return same
  })
}

let host, browser
try {
  host = await preview({
    root: import.meta.dirname,
    preview: { port: 4919, strictPort: true, headers: { 'content-security-policy': POLICY } },
  })
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await open()
  const root = page.locator('[data-kiln-root]')
  const side = root.locator('[data-test-kiln-sidebar]')
  const path = () => new URL(page.url()).pathname
  const title = name => root.locator('[data-test-kiln-title]', { hasText: name }).waitFor()

  await page.goto(BASE)
  await page.locator('#probe').waitFor()
  const before = await looks(page)
  await page.evaluate(() => (globalThis.sameLoad = true))

  await page.click('#open')
  await title('Stacks')
  await side.getByText('Lattice plan').waitFor()
  assert.equal(path(), '/kiln')
  assert.deepEqual(await looks(page), before, 'the host keeps its look beside the engine')
  const frame = { x: RAIL, y: HEADER, width: WIDTH - RAIL, height: HEIGHT - HEADER }
  assert.deepEqual(await root.locator('.kiln-frame').boundingBox(), frame)
  const sidebar = await side.boundingBox()
  assert.deepEqual([sidebar.x, sidebar.y, sidebar.height], [RAIL, HEADER, HEIGHT - HEADER])
  const skip = root.getByText('Skip to main content')
  assert.equal(await token(skip, 'opacity'), '0', 'the skip link does not cover the host')
  await page.keyboard.press('Tab')
  assert.equal(await token(skip, 'opacity'), '1')
  console.log('ok Kiln fills the place that the host gives, and the host keeps its look')

  // The tokens: of Joinery and of Kiln, not of the host. Also those made from a token.
  const primary = await token(root, '--primary')
  assert.notEqual(primary, '#b58900')
  assert.notEqual(parseFloat(await token(root, '--radius')), 0)
  assert.notEqual(parseFloat(await token(root, '--radius-lg')), 0)
  assert.notEqual(await token(root, '--card'), '#eee8d5')
  await page.keyboard.press('ControlOrMeta+k')
  const search = page.getByRole('dialog')
  await search.waitFor()
  assert.equal(await token(search, '--primary'), primary, 'a dialog has the tokens too')
  await page.keyboard.press('Escape')
  await search.waitFor({ state: 'detached' })
  // The host has a color for each link. The links of Kiln have their own.
  const link = root.getByRole('link', { name: 'Merge #224' })
  assert.equal(await token(link, 'color'), 'rgb(255, 255, 255)')
  console.log('ok the search, the links and the tokens have the look of Kiln')

  // The sidebar: links of the router, with an address for a new tab, and a mark on the page.
  const current = name =>
    until(`the mark on ${name}`, async () => {
      const marks = await side.locator('[aria-current="page"]').allInnerTexts()
      return marks.length === 1 && marks[0].trim().startsWith(name)
    })
  const operate = side.getByRole('link', { name: 'Operate' })
  assert.equal(await operate.getAttribute('href'), '/kiln/operate')
  await operate.click()
  await page.waitForURL(`${BASE}/kiln/operate`)
  await current('Operate')
  await side.getByRole('link', { name: 'Inbox' }).click()
  await page.waitForURL(`${BASE}/kiln?list=inbox`)
  await current('Inbox')
  await quiet(page)
  const made = (await calls(page)).length
  await page.click('#home')
  await root.waitFor({ state: 'detached' })
  // The list of Kiln reads again when the window gets the focus.
  await page.evaluate(() => globalThis.dispatchEvent(new Event('focus')))
  await page.waitForTimeout(300)
  assert.equal((await calls(page)).length, made, 'no request after the person leaves')
  assert.deepEqual(await looks(page), before, 'the host has its look again')
  await page.click('#open')
  // The router keeps the list that the person left.
  await title('Inbox')
  assert.ok(await page.evaluate(() => globalThis.sameLoad), 'with no page load')
  console.log('ok the links stay under the path of the host, and a person leaves and comes back')

  // A deep link, and the place of the parts that stay while the page scrolls.
  await page.goto(`${BASE}/kiln/${PR}/files`)
  await page.reload()
  const mark = side.locator('[data-test-kiln-tree-pr][aria-current="page"]')
  assert.match(await mark.innerText(), /^#224/)
  await page.goto(`${BASE}/kiln/${PLAN}?mode=lanes`)
  const section = root.locator('[data-test-kiln-plan-page-section-link]').first()
  assert.equal(await section.getAttribute('href'), `/kiln/${PLAN}?mode=lanes`)
  await page.mouse.move(WIDTH / 2, HEIGHT / 2)
  await page.mouse.wheel(0, 600)
  await until('the scroll', () => page.evaluate(() => scrollY >= 300))
  const y = HEADER - (await page.evaluate(() => scrollY))
  assert.equal(
    (await page.locator('.host-header').boundingBox()).y,
    y - HEADER,
    'the header scrolls',
  )
  assert.equal((await side.boundingBox()).y, HEADER, 'the sidebar stays')
  console.log('ok a deep link opens a pull request and a plan, and the sidebar stays in its place')

  // The color scheme is the one of the host: the class `dark` on <html>.
  const light = await token(root, '--background')
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  assert.notEqual(await token(root, '--background'), light)
  assert.equal(await token(root, 'color-scheme'), 'dark')
  console.log('ok Kiln has the color scheme of the host')

  // The session ends: the host opens its own page.
  await page.goto(`${BASE}/kiln`)
  await title('Stacks')
  await quiet(page)
  await page.evaluate(() => (globalThis.signedOut = true))
  await root.getByRole('button', { name: 'Refresh' }).click()
  await page.locator('#sign-in').waitFor()
  assert.equal(path(), '/sign-in')
  console.log('ok the host shows its sign-in page when the session ends')

  // A phone: the drawer closes after a link.
  const phone = await open({ viewport: { width: 390, height: 844 } })
  await phone.goto(`${BASE}/kiln/operate`)
  await phone
    .getByRole('button', { name: /sidebar|menu/i })
    .first()
    .click()
  await phone.getByRole('link', { name: 'Stacks' }).click()
  await phone.waitForURL(url => url.pathname === '/kiln')
  await until('the drawer closes', async () => !(await phone.getByRole('dialog').isVisible()))
  console.log('ok the pages open from the drawer of a phone')

  // Each page, with the data of the demo.
  const demo = await open()
  for (const name of PAGES) {
    await demo.goto(`${BASE}/kiln${name && !name.startsWith('?') ? '/' : ''}${name}`)
    await until(name, () => demo.locator('[data-kiln-root] main').innerText())
    await quiet(demo)
    // A page that moved to a different page must not pass for it.
    assert.equal(new URL(demo.url()).pathname, `/kiln/${name.split('?')[0]}`.replace(/\/$/, ''))
    assert.deepEqual(await looks(demo), before, `the host has its look on ${name}`)
    if (process.env.OUT)
      await demo.screenshot({ path: `${process.env.OUT}/${PAGES.indexOf(name)}.png` })
    for (const call of await calls(demo))
      if (call.status >= 400 && !EXPECTED.test(call.error))
        problems.push(`${name}: ${call.status} ${call.url} ${call.error}`)
  }
  console.log(`ok each of the ${PAGES.length} pages opens, and the host keeps its look`)

  await demo.goto(`${BASE}/kiln/there-is-no-such-page`)
  await demo.locator('#host-not-found').waitFor()
  console.log('ok the wildcard route of the host gets an address that Kiln does not have')

  assert.deepEqual(problems, [])
} catch (error) {
  console.error(error, problems)
  for (const [i, page] of (browser?.contexts() ?? []).flatMap(c => c.pages()).entries())
    await page.screenshot({ path: `failure-${i}.png` })
  process.exitCode = 1
} finally {
  await browser?.close()
  await host?.close()
}
