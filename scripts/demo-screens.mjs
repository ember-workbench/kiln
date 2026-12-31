#!/usr/bin/env node
// `node scripts/demo-screens.mjs [--site dist-site] [--screen <name>] [--channel chrome |
//   --executable <path>]`: the screen check of the demo (three-pane plan TP-11). The site step of
// the gate builds dist-site first.
//
// The script serves the site on 127.0.0.1 and opens each screen of the demo in Chromium, at 1440
// and at 2560 px wide, and on a phone of 390 by 844 px (FR-24): each screen of SCREENS of the
// click test, then the page of each pull request of the demo. It fails when:
//
// - the route of a screen goes to another screen, or the screen still loads after 10 seconds;
// - the main section of a screen has no text, or shows an empty state;
// - a pull request page has an empty description, a tab bar with each count at 0, no commit, no
//   check or no changed file, or a plan in the inspector that names no issue;
// - the content of the centre pane uses less than LAYOUT.share of its width, or leaves an empty
//   block wider than LAYOUT.gap px. So a narrow column in the middle of a wide pane fails;
// - text of the centre pane is on top of other text, or a box with hidden overflow cuts it;
// - a text of the page has a size that is not in SIZES, the type scale of the app;
// - on a phone, the page scrolls to the side, or its main heading is not in the first window.
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { SCREENS, demoUrl, routeProblem } from './demo-controls.mjs'
import { chromium, serve } from './perf.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** Each pull request of the demo, in the order of the sidebar: [repo, number]. */
export const DEMO_PRS = Object.freeze([
  ['joegaudet/ember-lattice', 231],
  ['joegaudet/ember-lattice', 229],
  ['joegaudet/ember-lattice', 226],
  ['joegaudet/ember-lattice', 224],
  ['joegaudet/kiln', 18],
  ['joegaudet/kiln', 17],
  ['joegaudet/harnessed', 145],
  ['joegaudet/harnessed', 144],
  ['joegaudet/harnessed', 142],
  ['joegaudet/harnessed', 141],
  ['joegaudet/harnessed', 147],
])

/** The widths of the window: the width of the boards, and a wide screen. */
export const WIDTHS = Object.freeze([1440, 2560])

/** The window of a phone in CSS px: each screen is checked on a phone too (FR-24). */
export const PHONE = Object.freeze({ width: 390, height: 844 })

/** True for a loading screen (boards Loading A and Loading B): its read of the list does not end. */
const isLoading = ({ route }) => route.startsWith('?loading=')

/** The widths of the check of each screen: the two wide windows, then the phone. */
export const CHECKED = Object.freeze([...WIDTHS, PHONE.width])

/**
 * The problems of a screen on a phone (FR-24): `scrollWidth` is the width of the document, and
 * `headings` the [top, bottom] of each visible `h1` of the centre pane. The page shows first, so
 * its main heading is whole in the first window.
 */
export function phoneProblems({ scrollWidth, headings }) {
  const problems = []
  if (scrollWidth > PHONE.width)
    problems.push(`the page is ${scrollWidth} px wide and scrolls to the side`)
  if (headings.length === 0) problems.push('the page has no main heading')
  else if (!headings.some(([top, bottom]) => top >= 0 && bottom <= PHONE.height))
    problems.push(`the main heading starts at ${headings[0][0]} px, under the first window`)
  return problems
}

/**
 * The layout rule of the centre pane: the content covers 85% of its width or more, and no empty
 * block is wider than 120 px. The gutters of 32 px on each side are inside both limits.
 */
export const LAYOUT = Object.freeze({ share: 0.85, gap: 120 })

/**
 * The screens with no layout check: the form of White label keeps the width of board Branding,
 * because the lines of a form must stay short. Its other checks still run.
 */
export const FORMS = Object.freeze(['White label'])

/** The screens of the check: each screen of the click test, then each pull request page. */
export function routesOf() {
  return [
    ...SCREENS.map(([name, route]) => ({ name, route, pr: false })),
    ...DEMO_PRS.map(([repo, number]) => ({
      name: `PR #${number}`,
      route: `/pr/${repo}/${number}/conversation`,
      pr: true,
    })),
  ]
}

/** The problems of the main section: its text, and the count of empty states in it. */
export function mainProblems({ text, empty }) {
  if (text.trim() === '') return ['the main section is empty']
  return empty > 0 ? ['the main section shows an empty state'] : []
}

/** Each pull request has commits, checks and changed files. */
const NEEDED = ['Commits', 'Checks', 'Files changed']

/**
 * The problems of a pull request page: `tabs` is [name, count] for each tab, `description` the
 * text of the description, and `plan` the text of the Plan card of the inspector.
 */
export function prProblems({ tabs, description, plan }) {
  const problems = []
  if (description.trim() === '') problems.push('the description is empty')
  if (tabs.every(([, count]) => count === 0)) problems.push('each count of the tab bar is 0')
  else
    for (const [name, count] of tabs)
      if (NEEDED.includes(name) && count === 0) problems.push(`the tab ${name} counts 0`)
  if (/names no issue/.test(plan)) problems.push('the plan of the inspector names no issue')
  return problems
}

/**
 * The layout problems of the centre pane: `pane` is its left and right edge, and `boxes` the
 * [left, right] of each visible part of its content (text, a border or a background).
 */
export function layoutProblems({ pane, boxes }) {
  const width = pane.right - pane.left
  const spans = boxes
    .map(([left, right]) => [Math.max(left, pane.left), Math.min(right, pane.right)])
    .filter(([left, right]) => right > left)
    .sort((a, b) => a[0] - b[0])
  const merged = []
  for (const span of spans) {
    const last = merged.at(-1)
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1])
    else merged.push([...span])
  }
  const used = merged.reduce((sum, [left, right]) => sum + right - left, 0)
  const edges = [pane.left, ...merged.flat(), pane.right]
  let gap = 0
  for (let i = 0; i < edges.length; i += 2) gap = Math.max(gap, edges[i + 1] - edges[i])
  const problems = []
  const share = used / width
  if (share < LAYOUT.share)
    problems.push(
      `the content uses ${Math.round(share * 100)}% of the pane, less than ${LAYOUT.share * 100}%`,
    )
  if (gap > LAYOUT.gap)
    problems.push(`an empty block of ${Math.round(gap)} px, more than ${LAYOUT.gap} px`)
  return problems
}

/** The tolerance of the text check, in px: two line boxes can touch. */
const TOUCH = 2

/** The type scale of the app in px (finding 8 of the app polish). The tokens are in app.css. */
export const SIZES = Object.freeze([12, 13, 14, 16, 20, 28])

/** The texts with a size that is not in the scale: `sizes` is [px, text] for each size of the page. */
export function sizeProblems(sizes) {
  return sizes
    .filter(([px]) => !SIZES.includes(px))
    .map(([px, text]) => `the text ${label(text)} is ${px} px, not one of ${SIZES.join(', ')}`)
}

const label = text => JSON.stringify(text.trim().slice(0, 40))

/**
 * The problems of the text of the centre pane: text on top of other text, and text that a box
 * with hidden overflow cuts (`clip` is that box). Text with an ellipsis is not in the list.
 */
export function textProblems(texts) {
  const problems = []
  for (const [i, a] of texts.entries()) {
    const { clip, rect } = a
    if (
      clip &&
      (rect.left < clip.left - TOUCH ||
        rect.right > clip.right + TOUCH ||
        rect.top < clip.top - TOUCH ||
        rect.bottom > clip.bottom + TOUCH)
    )
      problems.push(`the text ${label(a.text)} is cut at the edge of its box`)
    for (const b of texts.slice(i + 1)) {
      const x = Math.min(rect.right, b.rect.right) - Math.max(rect.left, b.rect.left)
      const y = Math.min(rect.bottom, b.rect.bottom) - Math.max(rect.top, b.rect.top)
      if (x > TOUCH && y > TOUCH)
        problems.push(`the text ${label(a.text)} overlaps ${label(b.text)}`)
    }
  }
  return problems.length > 3
    ? [...problems.slice(0, 3), `and ${problems.length - 3} more text problems`]
    : problems
}

export function readArgs(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      site: { type: 'string', default: join(ROOT, 'dist-site') },
      screen: { type: 'string', multiple: true },
      channel: { type: 'string', default: 'chrome' },
      executable: { type: 'string' },
    },
  })
  const all = routesOf()
  const names = values.screen ?? all.map(route => route.name)
  for (const name of names)
    if (!all.some(route => route.name === name))
      throw new Error(`No screen ${name}. The screens: ${all.map(r => r.name).join(', ')}`)
  return {
    site: resolve(values.site),
    routes: all.filter(route => names.includes(route.name)),
    channel: values.executable ? null : values.channel,
    executable: values.executable ?? null,
  }
}

// ---- The function below runs in the page: its globals are the globals of the page. ----

/** Reads the centre pane: its text, its empty states, its edges and the boxes of its content. */
function readMain() {
  const { document, getComputedStyle, NodeFilter } = globalThis
  const main = document.querySelector('[data-test-kiln-main]')
  const rect = main.getBoundingClientRect()
  // The toolbar, and the bar at the bottom of a phone, stay over the text that scrolls under them.
  const bars = [...main.querySelectorAll('.kiln-toolbar, .kiln-pr-bottom')]
  const inBar = el => bars.some(bar => bar.contains(el))
  // Text and boxes that a screen reader does not hear are not content, except the skeleton bars
  // of the loading state (boards Loading A and Loading B): they take the place of the content.
  const hidden = el => el.closest('[aria-hidden="true"]') !== null
  const skeleton = el =>
    el.closest(
      '[data-test-kiln-list-skeleton], [data-test-kiln-rows-skeleton], [data-test-kiln-stick-plans-skeleton]',
    ) !== null
  const boxes = []
  const texts = []
  // The nearest box that cuts its content: hidden overflow with no ellipsis and no scroll.
  // 'ellipsis', 'hidden' (text for a screen reader) and 'scroll' are not in the text check: the
  // user scrolls to text in a scroll box (the chart of board Stick scrolls at 1440 px).
  const clipOf = el => {
    for (let at = el; at && at !== main.parentElement; at = at.parentElement) {
      const style = getComputedStyle(at)
      if (style.textOverflow === 'ellipsis') return 'ellipsis'
      if (
        at !== main &&
        [style.overflowX, style.overflowY].some(o => o === 'auto' || o === 'scroll') &&
        (at.scrollWidth > at.clientWidth || at.scrollHeight > at.clientHeight)
      )
        return 'scroll'
      if ([style.overflowX, style.overflowY].some(o => o === 'hidden' || o === 'clip')) {
        const r = at.getBoundingClientRect()
        // A box of 1 px holds text for a screen reader only: it is not on the screen.
        if (r.width <= 2 || r.height <= 2) return 'hidden'
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
      }
    }
    return null
  }
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  let text = ''
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.nodeType === 3 ? node.parentElement : node
    if (!el || inBar(el) || !el.checkVisibility()) continue
    if (node.nodeType === 3) {
      if (node.textContent.trim() === '' || hidden(el)) continue
      text += `${node.textContent} `
      const range = document.createRange()
      range.selectNodeContents(node)
      const clip = clipOf(el)
      for (const r of range.getClientRects()) {
        if (r.width === 0) continue
        boxes.push([r.left, r.right])
        if (!['ellipsis', 'hidden', 'scroll'].includes(clip))
          texts.push({
            text: node.textContent,
            rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
            clip,
          })
      }
      continue
    }
    const style = getComputedStyle(el)
    const painted =
      style.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
      // A skeleton bar paints a gradient (the shimmer), with no background colour.
      style.backgroundImage !== 'none' ||
      ['Top', 'Bottom', 'Left', 'Right'].some(
        side =>
          style[`border${side}Style`] !== 'none' && parseFloat(style[`border${side}Width`]) > 0,
      ) ||
      ['svg', 'img', 'canvas', 'input', 'textarea', 'select'].includes(el.tagName.toLowerCase())
    // The centre pane paints its own background: only the boxes inside it count.
    if (painted && el !== main && (!hidden(el) || skeleton(el))) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) boxes.push([r.left, r.right])
    }
  }
  const empty = [...main.querySelectorAll('[data-slot="empty"], .kiln-empty')].filter(el =>
    el.checkVisibility(),
  ).length
  const tabs = [...main.querySelectorAll('[data-test-kiln-pr-tab]')].map(tab => {
    const count = Number(tab.querySelector('.kiln-count')?.textContent.trim() ?? 0)
    const name = tab.textContent.replace(/\d+/g, '').replace(/\s+/g, ' ').trim()
    return [name, count]
  })
  // "No description." is the text of a pull request with an empty body.
  const body = main.querySelector('[data-test-kiln-pr-description]')?.textContent.trim() ?? ''
  const description = body === 'No description.' ? '' : body
  const plan = document.querySelector('[data-test-kiln-pr-inspector]')?.textContent ?? ''
  // The first text of each size in the whole page: the sidebar, the centre and the inspector.
  const sizes = new Map()
  const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = all.nextNode(); node; node = all.nextNode()) {
    const el = node.parentElement
    if (node.textContent.trim() === '' || !el?.checkVisibility() || el.closest('script, style'))
      continue
    const px = Math.round(parseFloat(getComputedStyle(el).fontSize) * 100) / 100
    if (px > 0 && !sizes.has(px)) sizes.set(px, node.textContent)
  }
  const headings = [...main.querySelectorAll('h1')]
    .filter(el => el.checkVisibility())
    .map(el => el.getBoundingClientRect())
    .map(r => [Math.round(r.top), Math.round(r.bottom)])
  return {
    scrollWidth: document.documentElement.scrollWidth,
    headings,
    sizes: [...sizes],
    pane: { left: rect.left, right: rect.right },
    boxes,
    texts,
    text,
    empty,
    tabs,
    description,
    plan,
  }
}

async function check(page, demo, { name, route, pr }, width) {
  const phone = width === PHONE.width
  await page.setViewportSize({ width, height: phone ? PHONE.height : 900 })
  await page.goto('about:blank')
  await page.goto(demoUrl(demo, route))
  await page.waitForSelector('[data-test-kiln-main]', { timeout: 20_000 })
  // A loading screen stays busy: it does not wait for the end of the read.
  let busy = false
  if (!isLoading({ route }))
    await page
      .waitForFunction(
        () =>
          ![...globalThis.document.querySelectorAll('[data-slot="spinner"], .kiln-loading')].some(
            el => el.checkVisibility(),
          ) && globalThis.document.querySelector('[aria-busy="true"]') === null,
        undefined,
        { timeout: 10_000 },
      )
      .catch(() => (busy = true))
  await page.waitForTimeout(300)
  const read = await page.evaluate(readMain)
  const moved = routeProblem(route, page.url())
  return [
    ...(moved ? [moved] : []),
    ...(busy ? ['the screen still loads after 10 seconds'] : []),
    ...mainProblems(read),
    ...(pr ? prProblems(read) : []),
    ...(FORMS.includes(name) ? [] : layoutProblems(read)),
    ...textProblems(read.texts),
    ...sizeProblems(read.sizes),
    ...(phone ? phoneProblems(read) : []),
  ]
}

async function main() {
  const args = readArgs(process.argv.slice(2))
  if (!existsSync(join(args.site, 'demo', 'index.html')))
    throw new Error(`No demo in ${args.site}. Run: pnpm site`)
  const { server, origin } = await serve(args.site)
  const demo = `${origin}/demo/`
  const browser = await chromium().launch({
    ...(args.channel === null ? {} : { channel: args.channel }),
    ...(args.executable === null ? {} : { executablePath: args.executable }),
  })
  let checked = 0
  let failed = 0
  try {
    const page = await browser.newPage()
    for (const route of args.routes)
      for (const width of CHECKED) {
        checked++
        const problems = await check(page, demo, route, width)
        if (problems.length === 0) continue
        failed++
        console.log(`FAIL ${route.name} at ${width}: ${problems.join('; ')}`)
      }
  } finally {
    await browser.close()
    server.close()
  }
  console.log(`screens checked: ${checked}, pass: ${checked - failed}, fail: ${failed}`)
  if (failed > 0) process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
