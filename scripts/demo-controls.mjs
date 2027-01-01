#!/usr/bin/env node
// `node scripts/demo-controls.mjs [--site dist-site] [--screen <name>] [--workers 6]
//   [--shard 2/6] [--channel chrome | --executable <path>]`: the click test of the demo (three-pane plan TP-9).
// The site step of the gate builds dist-site first.
//
// The script serves the site on 127.0.0.1 and opens the demo (`/demo/`) in Chromium. On each
// screen of SCREENS, it finds each control (button, link, tab, switch, menu item, select and
// input), loads the screen again, activates the control and looks for a visible effect: a route
// change, a panel, menu or dialog that opens, a state change (aria-pressed, aria-selected,
// aria-checked, aria-expanded, text), a copied value, a toast, or a value in a field. A menu or a
// dialog that a control opens adds its own controls. A link out of the demo is not followed:
//
// - A link to another site must open in a new tab: `target="_blank"` and `rel` with noopener.
// - A link to another page of the site (for example "About Kiln") must go to a file of the site.
//
// A control fails when it has no effect, or when a click acts on it and it shows the arrow cursor
// (`arrowCursor`). The run fails on a console error, an uncaught error, a request that leaves
// 127.0.0.1, a screen whose route goes to another screen, or a screen with no control of its own.
import { existsSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { readShard } from './gate.mjs'
import { chromium, serve } from './perf.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** One page for each CPU, from 2 to 6: more pages than CPUs make the timings of a page flaky. */
export const WORKERS = Math.max(2, Math.min(6, availableParallelism()))

const LATTICE_STACK = '/stack/joegaudet/ember-lattice/12'
const HARNESSED_STACK = '/stack/joegaudet/harnessed/5'
const PR = '/pr/joegaudet/harnessed/144'
const HARNESSED_PLAN = '/plan/joegaudet/harnessed/prd/2026-12-01-playwright-driver'

/**
 * The screens of the demo that the sidebar reaches, as [name, the route in the hash]. A loading
 * screen has a query of the demo page before its hash.
 */
export const SCREENS = Object.freeze([
  ['Stacks, Tree', '/'],
  ['Stacks, Cards', '/?view=cards'],
  ['Stacks, Graph', '/?view=graph'],
  ['Inbox', '/?list=inbox'],
  ['Review requests', '/?list=review-requests'],
  ['Stack page, ember-lattice #12', LATTICE_STACK],
  ['Stack page, harnessed #5', HARNESSED_STACK],
  ['Stack page, harnessed #5, Tree', `${HARNESSED_STACK}?view=tree`],
  ['Plans', '/plans'],
  ['Plan page', HARNESSED_PLAN],
  ['Insights, Coder', '/repo/joegaudet/harnessed/insights'],
  // The tracker screens: the demo hides the tracker, and `?tracker=on` shows it.
  ['Insights, Feature cycles', '?tracker=on#/insights/cycles'],
  ['Insights, Estimates', '?tracker=on#/insights/estimates'],
  ['PR, Conversation', `${PR}/conversation`],
  ['PR, Commits', `${PR}/commits`],
  ['PR, Checks', `${PR}/checks`],
  ['PR, Files changed', `${PR}/files`],
  ['PR, Documents', `${PR}/documents`],
  ['PR, Polish', `${PR}/polish`],
  ['Polish report', `${PR}/polish/3`],
  // TP-11: the recorded data of the other pull requests: a failed job with its log, threads, a
  // removed file, and the single pull request #147.
  ['PR #142, Checks', '/pr/joegaudet/harnessed/142/checks'],
  ['PR #142, Files changed', '/pr/joegaudet/harnessed/142/files'],
  ['PR #18, Conversation', '/pr/joegaudet/kiln/18/conversation'],
  ['PR #17, Files changed', '/pr/joegaudet/kiln/17/files'],
  ['PR #147, Conversation', '/pr/joegaudet/harnessed/147/conversation'],
  ['Issues', '?tracker=on#/issues'],
  ['Story stick, plans', '?tracker=on#/stick'],
  ['Story stick', '?tracker=on#/stick/joegaudet/ember-lattice/2026-12-04-template-configuration'],
  ['Story stick of the issues', '?tracker=on#/issues/stick?project=Playwright%20driver'],
  ['Issues, planning', '?tracker=on#/issues/planning'],
  ['Operate, production', '?tracker=on#/operate'],
  ['White label', '/settings/white-label'],
  // The loading state (boards Loading A and Loading B): the query of the demo page holds the read
  // of the list, so the screen keeps its skeleton bars, or its last list from the cache.
  ['Loading A, first visit', '?loading=first#/'],
  ['Loading B, repeat visit', '?loading=repeat#/'],
  ['Connections', '/settings/connections'],
])

/**
 * True for a loading screen (boards Loading A and Loading B): its read of the list does not end,
 * so a wait for the end of the read only loses time.
 */
export const isLoading = route => route.startsWith('?loading=')

/**
 * The screens with many controls, and their count of controls. Another screen has about 25. A
 * count that is old makes the shards less equal, and leaves no screen out.
 */
const CONTROLS_OF = {
  Issues: 120,
  'Stacks, Cards': 106,
  'Stack page, harnessed #5': 48,
  'Stacks, Tree': 46,
  'Stack page, ember-lattice #12': 43,
  'Issues, planning': 42,
  'Stacks, Graph': 39,
}

/**
 * The screens of the shard `index` of `count` (`--shard 2/6`): each screen, the one with the most
 * controls first, goes to the shard with the fewest controls. So each screen is in one shard.
 */
export function shardOf(screens, index, count) {
  const shards = Array.from({ length: count }, () => ({ screens: [], controls: 0 }))
  const sizeOf = ([name]) => CONTROLS_OF[name] ?? 25
  for (const screen of [...screens].sort((a, b) => sizeOf(b) - sizeOf(a))) {
    const least = shards.reduce((a, b) => (b.controls < a.controls ? b : a))
    least.screens.push(screen)
    least.controls += sizeOf(screen)
  }
  const own = shards[index - 1].screens
  return screens.filter(screen => own.includes(screen))
}

/**
 * The address of a screen of the demo: the route in the hash, or a query of the demo page and a
 * hash (`?loading=first#/`).
 */
export function demoUrl(demo, route) {
  return route.startsWith('?') ? `${demo}${route}` : `${demo}#${route}`
}

/**
 * The problem of a screen that shows the page of another route, or null. `url` is the address of
 * the page after the load: a redirect shows a good page, so its content cannot tell.
 */
export function routeProblem(route, url) {
  const wanted = route.slice(route.indexOf('#') + 1)
  const at = new URL(url).hash.slice(1)
  return decodeURI(at) === decodeURI(wanted) ? null : `the route ${wanted} went to ${at || '/'}`
}

/**
 * The keys of the sidebar (board Sidebar): the search, the collapse of the sidebar, and the search
 * with the sidebar hidden. With more keys, the effect of the last key counts.
 */
export const KEYS = Object.freeze([
  ['Stacks, Tree', 'ControlOrMeta+k'],
  ['Stacks, Tree', 'ControlOrMeta+b'],
  ['Stacks, Tree', ['ControlOrMeta+b', 'ControlOrMeta+k']],
])

/** The roles whose current choice stays when the user picks it again. */
const CHOICES = new Set(['radio', 'input:radio', 'tab', 'option', 'menuitemradio'])

/**
 * True when a click on the control keeps the current choice, so no effect is right: a checked
 * radio, a selected tab or option, or the pressed item of a toggle group. A checkbox or a switch
 * is not a choice: a click must toggle it.
 */
export function keepsChoice({ role, checked, selected, pressed }) {
  if (pressed) return true
  return CHOICES.has(role) && [checked, selected].some(value => value === 'true')
}

/**
 * The roles that show the pointer: a click acts on them. A text field shows the text cursor, and a
 * menu item or an option shows the arrow, as in a native menu.
 */
const POINTER = new Set([
  'button',
  'link',
  'summary',
  'select',
  'tab',
  'switch',
  'checkbox',
  'radio',
  'treeitem',
  'input:checkbox',
  'input:radio',
  'input:button',
  'input:submit',
  'input:reset',
])

/** The problem of a control that a click acts on and that shows the arrow, or null. */
export function arrowCursor({ role, cursor }) {
  return POINTER.has(role) && (cursor === 'default' || cursor === 'auto')
    ? 'shows the arrow cursor, not the pointer'
    : null
}

/** The result of a control, with the problem of its cursor. The controls that it opened stay. */
export function withCursor(result, control) {
  const arrow = arrowCursor(control)
  if (!arrow) return result
  return {
    ...result,
    pass: false,
    reason: result.pass ? arrow : `${result.reason}; ${arrow}`,
  }
}

/** A control that a click toggles: the script clicks it again, so the next control sees no change. */
const TOGGLES = new Set(['checkbox', 'input:checkbox', 'switch', 'menuitemcheckbox'])

/** A menu or a dialog that a control opens: its controls are controls of the screen too. */
const DEPTH = 2

/** The parts of a snapshot of the page that show a visible effect. */
export const EFFECTS = Object.freeze([
  ['url', 'the route changed'],
  ['text', 'the text changed'],
  ['states', 'a state changed (aria-pressed, aria-selected, aria-checked, aria-expanded)'],
  ['look', 'the theme or the layout changed'],
  ['values', 'a field changed'],
  ['layers', 'a menu, dialog or panel opened or closed'],
  ['clipboard', 'the clipboard changed'],
  ['downloads', 'a file downloaded'],
])

/** The effects between two snapshots of the page: the keys of EFFECTS that differ. */
export function effectsOf(before, after) {
  return EFFECTS.filter(([key]) => before[key] !== after[key]).map(([key]) => key)
}

/**
 * The check of a link that leaves the demo, or null for a link of the demo. `demo` is the URL of
 * the page of the demo (no hash).
 */
export function leaving(href, target, rel, demo) {
  const url = new URL(href, demo)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  const base = new URL(demo)
  if (url.origin !== base.origin) {
    const tokens = (rel ?? '').split(/\s+/)
    if (target !== '_blank') return { kind: 'external', problem: 'it does not open a new tab' }
    if (!tokens.includes('noopener') && !tokens.includes('noreferrer'))
      return { kind: 'external', problem: 'its rel has no noopener' }
    return { kind: 'external', problem: null }
  }
  if (url.pathname === base.pathname) return null
  return { kind: 'site', path: url.pathname, problem: null }
}

/** A line of the report for each screen, then the totals. */
export function summary(results) {
  const lines = []
  const screens = [...new Set(results.map(r => r.screen))]
  for (const screen of screens) {
    const of = results.filter(r => r.screen === screen)
    const failed = of.filter(r => !r.pass)
    lines.push(`${screen}: ${of.length} controls, ${of.length - failed.length} pass`)
    for (const r of failed) lines.push(`  FAIL ${r.label}: ${r.reason}`)
  }
  const pass = results.filter(r => r.pass).length
  lines.push(`controls found: ${results.length}, pass: ${pass}, fail: ${results.length - pass}`)
  return lines
}

export function readArgs(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      site: { type: 'string', default: join(ROOT, 'dist-site') },
      screen: { type: 'string', multiple: true },
      shard: { type: 'string' },
      workers: { type: 'string', default: String(WORKERS) },
      channel: { type: 'string', default: 'chrome' },
      executable: { type: 'string' },
      match: { type: 'string' },
      verbose: { type: 'boolean', default: false },
    },
  })
  const names = values.screen ?? SCREENS.map(([name]) => name)
  for (const name of names)
    if (!SCREENS.some(([n]) => n === name))
      throw new Error(`No screen ${name}. The screens: ${SCREENS.map(([n]) => n).join(', ')}`)
  const workers = Number(values.workers)
  if (!Number.isInteger(workers) || workers < 1) throw new Error('--workers must be 1 or more')
  let screens = SCREENS.filter(([name]) => names.includes(name))
  if (values.shard !== undefined) screens = shardOf(screens, ...readShard(values.shard))
  if (screens.length === 0) throw new Error(`The shard ${values.shard} has no screen`)
  return {
    site: resolve(values.site),
    screens,
    workers,
    channel: values.executable ? null : values.channel,
    executable: values.executable ?? null,
    match: values.match ?? null,
    verbose: values.verbose,
  }
}

// ---- The functions below run in the page: their globals are the globals of the page. ----

/** The selector of each control that a user can activate. */
const CONTROLS = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  '[contenteditable="true"]',
  // The window splitter of a side bar (TP-13): a focusable separator.
  '[role="separator"][tabindex="0"]',
  ...[
    'button',
    'link',
    'tab',
    'switch',
    'checkbox',
    'radio',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'combobox',
    'treeitem',
    'slider',
  ].map(role => `[role="${role}"]`),
].join(',')

/**
 * Finds the visible controls that are not disabled, in document order. With `fresh`, only the
 * controls that have no mark from an earlier call. Each control gets the mark
 * `data-kiln-ctl="<n>"`, so the script can find it again.
 */
function findControls({ selector, fresh }) {
  const { document } = globalThis
  const nameOf = el => {
    const by = el.getAttribute('aria-labelledby')
    const labelled = by
      ? by
          .split(/\s+/)
          .map(id => document.getElementById(id)?.textContent ?? '')
          .join(' ')
      : ''
    const label = el.labels?.[0]?.textContent ?? ''
    const raw =
      el.getAttribute('aria-label') ||
      labelled ||
      (el.matches('input,select,textarea') ? label : el.innerText || el.textContent) ||
      el.getAttribute('title') ||
      el.getAttribute('placeholder') ||
      el.getAttribute('name') ||
      el.getAttribute('value') ||
      ''
    return raw.replace(/\s+/g, ' ').trim().slice(0, 70)
  }
  const roleOf = el => {
    const role = el.getAttribute('role')
    if (role) return role
    const tag = el.tagName.toLowerCase()
    if (tag === 'a') return 'link'
    if (tag === 'input') return `input:${el.type}`
    return tag
  }
  const found = []
  let next = Number(document.documentElement.dataset.kilnCtlNext ?? 0)
  for (const el of document.querySelectorAll(selector)) {
    if (el.closest('[aria-hidden="true"], [inert]')) continue
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: false })) continue
    // A control inside a control (a button in a link) is one control.
    if (el.parentElement?.closest(selector)?.matches('a[href], button, [role="button"]')) continue
    // As the cursor rule of Kiln (app/app/styles/cursor.css): data-disabled="false" is enabled.
    const disabled = el.matches(
      ':disabled, [aria-disabled="true"], [data-disabled]:not([data-disabled="false"])',
    )
    if (fresh && el.dataset.kilnCtl !== undefined) continue
    if (el.dataset.kilnCtl === undefined) el.dataset.kilnCtl = String(next++)
    found.push({
      id: el.dataset.kilnCtl,
      role: roleOf(el),
      name: nameOf(el),
      disabled,
      cursor: globalThis.getComputedStyle(el).cursor,
      href: el.tagName === 'A' ? el.href : null,
      target: el.getAttribute('target'),
      rel: el.getAttribute('rel'),
      download: el.hasAttribute('download'),
      // The state of a choice: `keepsChoice` decides if a click on it keeps it.
      checked:
        el.type === 'radio' || el.type === 'checkbox'
          ? String(el.checked)
          : el.getAttribute('aria-checked'),
      selected: el.getAttribute('aria-selected'),
      pressed: el.getAttribute('aria-pressed') === 'true' && el.closest('[role="group"]') !== null,
      // The sidebar is the same on each screen: the script checks each of its controls one time.
      shared: el.closest('[data-test-kiln-sidebar]') !== null,
    })
  }
  document.documentElement.dataset.kilnCtlNext = String(next)
  return found
}

/** The snapshot of the page, for the effects of a control. Tooltips do not count. */
function snapshot() {
  const { document, location, getComputedStyle } = globalThis
  const ATTRS = [
    'aria-pressed',
    'aria-selected',
    'aria-checked',
    'aria-expanded',
    'aria-current',
    'open',
    'hidden',
  ]
  const states = []
  for (const el of document.body.querySelectorAll('*')) {
    for (const name of ATTRS)
      if (el.hasAttribute(name)) states.push(`${name}=${el.getAttribute(name)}`)
    if (el.hasAttribute('data-state') && el.dataset.slot !== 'tooltip-trigger')
      states.push(`state=${el.dataset.state}`)
  }
  const tooltips = [...document.querySelectorAll('[data-slot="tooltip-content"], [role="tooltip"]')]
  let text = document.body.innerText
  for (const tip of tooltips) if (tip.innerText) text = text.split(tip.innerText).join('')
  const values = [...document.querySelectorAll('input, textarea, select')].map(el =>
    el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : el.value,
  )
  const html = document.documentElement
  const layers = document.querySelectorAll(
    '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], dialog[open], [data-kiln-inspector], aside',
  )
  return {
    url: location.href,
    text,
    states: states.join('|'),
    look: [
      html.className,
      html.getAttribute('style'),
      html.dataset.theme,
      getComputedStyle(document.body).backgroundColor,
      ...[...document.querySelectorAll('[data-test-kiln-sidebar], [data-test-kiln-inspector]')].map(
        el => `${el.getBoundingClientRect().width}`,
      ),
    ].join('|'),
    values: JSON.stringify(values),
    layers: String([...layers].filter(el => el.checkVisibility()).length),
    // The element with the focus, when it is not a control: a skip link moves it to the main pane.
    focus:
      !document.activeElement ||
      document.activeElement === document.body ||
      document.activeElement.dataset.kilnCtl !== undefined
        ? ''
        : `${document.activeElement.tagName}#${document.activeElement.id}`,
  }
}

/** Resolves when the DOM has had no change for `quietMs`, or after `maxMs`. */
function quiet({ quietMs, maxMs }) {
  const { document, MutationObserver, setTimeout, clearTimeout } = globalThis
  return new Promise(done => {
    let timer
    const end = setTimeout(finish, maxMs)
    const observer = new MutationObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(finish, quietMs)
    })
    function finish() {
      observer.disconnect()
      clearTimeout(timer)
      clearTimeout(end)
      done()
    }
    observer.observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    })
    timer = setTimeout(finish, quietMs)
  })
}

// ---- The runner. ----

const SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
)

/** One page of a worker, with the checks that apply to each control. */
async function openPage(context, origin) {
  const page = await context.newPage()
  const problems = []
  page.on('console', message => {
    if (message.type() === 'error') problems.push(`console error: ${message.text()}`)
  })
  page.on('pageerror', error => problems.push(`uncaught error: ${error.message}`))
  await page.route('**/*', route => {
    const url = route.request().url()
    if (url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:'))
      return route.continue()
    problems.push(`a request left 127.0.0.1: ${url}`)
    return route.abort()
  })
  const downloads = []
  page.on('download', download => downloads.push(download.suggestedFilename()))
  return { page, problems, downloads }
}

const SETTLE = { quietMs: 200, maxMs: 4000 }

/** Opens the screen in a new page load, so that the state of a control does not stay. */
async function load(tab, demo, route) {
  await tab.page.goto('about:blank')
  await tab.page.goto(demoUrl(demo, route))
  await tab.page.waitForSelector('[data-test-kiln-shell]', { timeout: 20_000 })
  // The screen has read its data when no spinner shows, and the DOM is still.
  // A loading screen keeps its spinner: each load of it waited here for 15 seconds.
  if (!isLoading(route))
    await tab.page
      .waitForFunction(
        () =>
          ![...globalThis.document.querySelectorAll('[data-slot="spinner"], .kiln-loading')].some(
            el => el.checkVisibility(),
          ),
        null,
        { timeout: 15_000 },
      )
      .catch(() => {
        throw new Error(`the screen ${route} still loads after 15 seconds`)
      })
  await tab.page.evaluate(quiet, { quietMs: 400, maxMs: 8000 })
}

async function snap(tab) {
  const state = await tab.page.evaluate(snapshot)
  const clipboard = await tab.page
    .evaluate(() => globalThis.navigator.clipboard.readText())
    .catch(() => '')
  return { ...state, clipboard, downloads: String(tab.downloads.length) }
}

/** The place of each control among the controls with its role and name. */
export function withNth(controls) {
  const seen = new Map()
  return controls.map(control => {
    const key = `${control.role}|${control.name}`
    const nth = seen.get(key) ?? 0
    seen.set(key, nth + 1)
    return { ...control, nth }
  })
}

/**
 * Replays the steps of a path, and gives the control of the last step. A step names its control
 * by role, name and place; a step after the first looks only at the controls that the step before
 * it opened, and waits up to 2 seconds for them.
 */
async function reach(tab, path) {
  let known = new Set()
  for (let i = 0; i < path.length; i++) {
    const step = path[i]
    let control
    for (const end = Date.now() + 2000; ;) {
      const all = await tab.page.evaluate(findControls, { selector: CONTROLS, fresh: false })
      const fresh = withNth(all.filter(c => !known.has(c.id)))
      control = fresh.find(c => c.role === step.role && c.name === step.name && c.nth === step.nth)
      if (control || Date.now() > end) break
      await tab.page.waitForTimeout(200)
    }
    if (!control) throw new Error('the control moved (found none)')
    if (i === path.length - 1) return control
    known = new Set(
      (await tab.page.evaluate(findControls, { selector: CONTROLS, fresh: false })).map(c => c.id),
    )
    await activate(tab, control)
    await tab.page.evaluate(quiet, SETTLE)
  }
  throw new Error('empty path')
}

const TEXT = /^input:(text|search|email|url|number|tel|password)$|^textarea$|^combobox$/
/** A value for each input of a date or a time. */
const DATES = {
  'input:date': '2026-12-31',
  'input:datetime-local': '2026-12-31T09:30',
  'input:time': '09:30',
  'input:month': '2026-12',
  'input:week': '2026-W52',
}

/** Activates one control as a user does. */
async function activate(tab, control) {
  const element = tab.page.locator(`[data-kiln-ctl="${control.id}"]`)
  if (control.role === 'input:file') {
    await element.setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: SVG })
    return
  }
  if (TEXT.test(control.role) || control.role === '[contenteditable]') {
    const isNumber = control.role === 'input:number'
    await element.fill(isNumber ? '7' : 'kiln demo', { timeout: 5000 })
    return
  }
  if (control.role in DATES) {
    await element.fill(DATES[control.role], { timeout: 5000 })
    return
  }
  if (control.role === 'input:color') {
    await element.fill('#336699')
    return
  }
  if (control.role === 'input:range') {
    await element.fill(String(await element.evaluate(el => el.max || '100')))
    return
  }
  if (control.role === 'select') {
    const values = await element.evaluate(el =>
      [...el.options].filter(o => !o.selected && !o.disabled).map(o => o.value),
    )
    if (values.length > 0) await element.selectOption(values[0])
    return
  }
  // A window splitter moves with the keys (TP-13): ArrowRight changes the width of its bar.
  if (control.role === 'separator') {
    await element.focus({ timeout: 10_000 })
    await tab.page.keyboard.press('ArrowRight')
    return
  }
  // A control that shows only with the focus (a skip link) gets the keys, as a user gives them.
  const box = await element.boundingBox()
  if (box === null || box.width <= 1 || box.height <= 1) {
    await element.focus({ timeout: 10_000 })
    await tab.page.keyboard.press('Enter')
    return
  }
  try {
    await element.click({ timeout: 5000 })
  } catch (error) {
    // A layer covers the control: the keys.
    if (!/Timeout/.test(error.message)) throw error
    await element.focus({ timeout: 10_000 })
    await tab.page.keyboard.press('Enter')
  }
}

/** Checks one control, and gives its result and the controls that it opened. */
async function check(tab, demo, task) {
  await load(tab, demo, task.route)
  if (task.key) {
    const keys = [task.key].flat()
    for (const key of keys.slice(0, -1)) {
      await tab.page.keyboard.press(key)
      await tab.page.evaluate(quiet, SETTLE)
    }
    const before = await snap(tab)
    await tab.page.keyboard.press(keys.at(-1))
    await tab.page.evaluate(quiet, SETTLE)
    const effects = effectsOf(before, await snap(tab))
    return { pass: effects.length > 0, reason: effects.length ? effects.join(', ') : 'no effect' }
  }
  const control = await reach(tab, task.path)
  return withCursor(await act(tab, demo, control, task), control)
}

/** Activates one control that `reach` found, and gives its result and the controls it opened. */
async function act(tab, demo, control, task) {
  if (control.href) {
    const out = leaving(control.href, control.target, control.rel, demo)
    if (out?.kind === 'external')
      return {
        pass: out.problem === null,
        reason: out.problem ?? `opens ${control.href} in a new tab`,
      }
    if (out?.kind === 'site') {
      const response = await tab.page.request.get(new URL(out.path, demo).href)
      return {
        pass: response.ok(),
        reason: response.ok() ? `goes to ${out.path}` : `${out.path} is not a file of the site`,
      }
    }
  }
  await tab.page.evaluate(() => globalThis.navigator.clipboard.writeText('kiln-click-test'))
  const before = await snap(tab)
  await activate(tab, control)
  await tab.page.evaluate(quiet, SETTLE)
  let after = await snap(tab)
  let effects = effectsOf(before, after)
  // A slow effect (a busy computer, an animation): look again for up to 3 seconds.
  for (const end = Date.now() + 3000; effects.length === 0 && Date.now() < end;) {
    await tab.page.waitForTimeout(250)
    after = await snap(tab)
    effects = effectsOf(before, after)
  }
  // The focus moved to another part of the page (a skip link).
  if (effects.length === 0 && after.focus !== before.focus && after.focus !== '')
    effects = ['focus']
  // The current page link: it goes to the page that shows. The current choice: it stays.
  if (effects.length === 0 && control.href && control.href === before.url)
    return { pass: true, reason: 'links to the page that shows' }
  if (effects.length === 0 && keepsChoice(control))
    return { pass: true, reason: 'the current choice stays' }
  // Put a checkbox or a switch back, as the user would.
  if (effects.length > 0 && TOGGLES.has(control.role)) {
    await activate(tab, control)
    await tab.page.evaluate(quiet, SETTLE)
  }
  let opened = []
  if (task.path.length < DEPTH && after.url === before.url)
    opened = withNth(await tab.page.evaluate(findControls, { selector: CONTROLS, fresh: true }))
  return {
    pass: effects.length > 0,
    reason: effects.length > 0 ? effects.join(', ') : 'no visible effect',
    opened,
  }
}

async function discover(tab, demo, route) {
  await load(tab, demo, route)
  return withNth(await tab.page.evaluate(findControls, { selector: CONTROLS, fresh: false }))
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
  const results = []
  const runProblems = new Set()
  try {
    const newContext = async () => {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        acceptDownloads: true,
      })
      await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
      // Each load starts with no saved preferences, so a control does not change the next one.
      await context.addInitScript(() => {
        try {
          globalThis.localStorage.clear()
          globalThis.sessionStorage.clear()
        } catch {
          // A page with no storage.
        }
      })
      return context
    }
    const queue = []
    const seen = new Map()
    const sharedSeen = new Set()
    const scout = await openPage(await newContext(), origin)
    for (const screen of args.screens) {
      const [name, route] = screen
      const controls = await discover(scout, demo, route)
      const labels = new Set()
      seen.set(name, labels)
      const moved = routeProblem(route, scout.page.url())
      if (moved) runProblems.add(`${name}: ${moved}`)
      if (!controls.some(control => !control.disabled && !control.shared))
        runProblems.add(`${name}: the screen has no control of its own`)
      for (const control of controls) {
        labels.add(`${control.role}|${control.name}`)
        if (control.disabled) continue
        if (control.shared) {
          const key = `${control.role}|${control.name}|${control.href}`
          if (sharedSeen.has(key)) continue
          sharedSeen.add(key)
        }
        const label = `${control.role} "${control.name}"`
        if (args.match !== null && !label.includes(args.match)) continue
        queue.push({
          screen: name,
          route,
          path: [{ nth: control.nth, role: control.role, name: control.name }],
          label,
        })
      }
      for (const [keyScreen, key] of KEYS)
        if (keyScreen === name)
          queue.push({
            screen: name,
            route,
            key,
            label: `key ${[key].flat().join(' then ')}`,
            path: [],
          })
      for (const problem of scout.problems) runProblems.add(`${name}: ${problem}`)
      scout.problems.length = 0
    }
    await scout.page.context().close()
    console.error(`demo-controls: ${queue.length} controls on ${args.screens.length} screens`)

    const worker = async () => {
      const tab = await openPage(await newContext(), origin)
      try {
        while (queue.length > 0) {
          const task = queue.shift()
          let result
          try {
            result = await check(tab, demo, task)
          } catch (error) {
            result = { pass: false, reason: error.message.split('\n')[0] }
          }
          if (tab.problems.length > 0) {
            result = { pass: false, reason: tab.problems.join('; ') }
            tab.problems.length = 0
          }
          results.push({
            screen: task.screen,
            label: task.label,
            pass: result.pass,
            reason: result.reason,
          })
          if (results.length % 100 === 0) console.error(`demo-controls: ${results.length} checked`)
          // The controls of a menu or a dialog that the control opened.
          const labels = seen.get(task.screen)
          for (const control of result.opened ?? []) {
            const id = `${control.role}|${control.name}`
            if (control.disabled || labels.has(id)) continue
            labels.add(id)
            queue.push({
              screen: task.screen,
              route: task.route,
              path: [...task.path, { nth: control.nth, role: control.role, name: control.name }],
              label: `${task.label} > ${control.role} "${control.name}"`,
            })
          }
        }
      } finally {
        await tab.page.context().close()
      }
    }
    // A worker stops when the queue is empty; a later control can add to it, so run rounds.
    while (queue.length > 0) await Promise.all(Array.from({ length: args.workers }, worker))
  } finally {
    await browser.close()
    server.close()
  }
  const order = new Map(args.screens.map(([name], i) => [name, i]))
  results.sort((a, b) => order.get(a.screen) - order.get(b.screen))
  if (args.verbose)
    for (const r of results)
      console.log(`${r.pass ? 'pass' : 'FAIL'} ${r.screen} | ${r.label} | ${r.reason}`)
  if (results.length === 0) runProblems.add('no control was checked')
  for (const line of summary(results)) console.log(line)
  for (const problem of runProblems) console.log(`FAIL ${problem}`)
  if (results.some(r => !r.pass) || runProblems.size > 0) process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
