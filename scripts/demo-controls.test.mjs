import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  arrowCursor,
  demoUrl,
  withCursor,
  effectsOf,
  keepsChoice,
  KEYS,
  leaving,
  readArgs,
  routeProblem,
  SCREENS,
  summary,
  withNth,
  WORKERS,
  shardOf,
} from './demo-controls.mjs'

const DEMO = 'http://127.0.0.1:4500/demo/'

test('each tracker screen opens the demo with the tracker on, and no other screen does', () => {
  const tracker = SCREENS.filter(([, route]) =>
    /#\/(issues|stick|operate|insights\/(cycles|estimates))/.test(`#${route.split('#').pop()}`),
  )
  assert.equal(tracker.length, 8)
  for (const [name, route] of SCREENS)
    assert.equal(
      route.startsWith('?tracker=on#'),
      tracker.some(([n]) => n === name),
      name,
    )
})

test('the screens are the screens that the sidebar reaches, each with its own route', () => {
  const names = SCREENS.map(([name]) => name)
  for (const name of [
    'Stacks, Tree',
    'Stacks, Cards',
    'Stacks, Graph',
    'Inbox',
    'Review requests',
    'Plans',
    'Plan page',
    'Insights, Coder',
    'PR, Conversation',
    'PR, Polish',
    'Polish report',
    'Issues',
    'Story stick',
    'Story stick, plans',
    'Issues, planning',
    'Operate, production',
    'White label',
    'Connections',
  ])
    assert.ok(names.includes(name), name)
  assert.equal(new Set(SCREENS.map(([, route]) => route)).size, SCREENS.length)
  for (const [screen] of KEYS) assert.ok(names.includes(screen))
})

// The loading state (work item 6): the loading screens of boards Loading A and Loading B, with
// the query of the demo page that holds the read of the list.
test('the loading screens have the query of the demo page before the route', () => {
  assert.deepEqual(
    SCREENS.filter(([name]) => name.startsWith('Loading')),
    [
      ['Loading A, first visit', '?loading=first#/'],
      ['Loading B, repeat visit', '?loading=repeat#/'],
    ],
  )
  assert.equal(demoUrl(DEMO, '/?view=cards'), `${DEMO}#/?view=cards`)
  assert.equal(demoUrl(DEMO, '?loading=first#/'), `${DEMO}?loading=first#/`)
})

test('a screen whose route goes to another screen is a problem', () => {
  assert.equal(routeProblem('/plans', `${DEMO}#/plans`), null)
  assert.equal(routeProblem('/?view=cards', `${DEMO}#/?view=cards`), null)
  assert.equal(routeProblem('?tracker=on#/issues', `${DEMO}?tracker=on#/issues`), null)
  const spaces = '?tracker=on#/issues/stick?project=Playwright%20driver'
  assert.equal(routeProblem(spaces, `${DEMO}${spaces}`), null)
  assert.equal(routeProblem('/plans', `${DEMO}#/`), 'the route /plans went to /')
  assert.equal(routeProblem('/?list=inbox', `${DEMO}#/`), 'the route /?list=inbox went to /')
})

test('a control has an effect when a part of the snapshot changes', () => {
  const base = {
    url: 'a',
    text: 'b',
    states: '',
    look: '',
    values: '[]',
    layers: '0',
    clipboard: 'x',
    downloads: '0',
  }
  assert.deepEqual(effectsOf(base, { ...base }), [])
  assert.deepEqual(effectsOf(base, { ...base, states: 'aria-pressed=true' }), ['states'])
  assert.deepEqual(effectsOf(base, { ...base, url: 'c', clipboard: 'kiln' }), ['url', 'clipboard'])
})

test('a link to another site must open a new tab with noopener', () => {
  assert.deepEqual(leaving('https://github.com/a', '_blank', 'noopener noreferrer', DEMO), {
    kind: 'external',
    problem: null,
  })
  assert.equal(
    leaving('https://github.com/a', null, null, DEMO).problem,
    'it does not open a new tab',
  )
  assert.equal(
    leaving('https://github.com/a', '_blank', '', DEMO).problem,
    'its rel has no noopener',
  )
})

test('a link of the demo is clicked, and a link to another page of the site is checked', () => {
  assert.equal(leaving(`${DEMO}#/issues`, null, null, DEMO), null)
  assert.equal(leaving('mailto:a@b.c', null, null, DEMO), null)
  assert.deepEqual(leaving('../app/', null, null, DEMO), {
    kind: 'site',
    path: '/app/',
    problem: null,
  })
})

test('the summary gives each screen, each failure and the totals', () => {
  assert.deepEqual(
    summary([
      { screen: 'Issues', label: 'button "New issue"', pass: true, reason: 'layers' },
      { screen: 'Issues', label: 'button "Export"', pass: false, reason: 'no visible effect' },
    ]),
    [
      'Issues: 2 controls, 1 pass',
      '  FAIL button "Export": no visible effect',
      'controls found: 2, pass: 1, fail: 1',
    ],
  )
})

test('a control is found again by its role, its name and its place among the same', () => {
  assert.deepEqual(
    withNth([
      { role: 'button', name: 'LAT-42' },
      { role: 'link', name: 'LAT-42' },
      { role: 'button', name: 'LAT-42' },
    ]).map(c => c.nth),
    [0, 0, 1],
  )
})

test('the arguments: each screen in one page for each CPU (2 to 6) on Chrome, or some screens', () => {
  const args = readArgs([])
  assert.equal(args.screens.length, SCREENS.length)
  assert.equal(args.workers, WORKERS)
  assert.ok(WORKERS >= 2 && WORKERS <= 6)
  assert.equal(args.channel, 'chrome')
  assert.match(args.site, /dist-site$/)
  assert.deepEqual(
    readArgs(['--screen', 'Issues']).screens.map(([name]) => name),
    ['Issues'],
  )
  assert.throws(() => readArgs(['--screen', 'Nope']), /No screen Nope/)
  assert.throws(() => readArgs(['--workers', '0']), /--workers/)
})

test('the current choice stays only for a radio, a tab, an option and a pressed toggle item', () => {
  const control = (role, attrs = {}) => ({
    role,
    checked: null,
    selected: null,
    pressed: false,
    ...attrs,
  })
  assert.equal(keepsChoice(control('radio', { checked: 'true' })), true)
  assert.equal(keepsChoice(control('input:radio', { checked: 'true' })), true)
  assert.equal(keepsChoice(control('tab', { selected: 'true' })), true)
  assert.equal(keepsChoice(control('option', { selected: 'true' })), true)
  assert.equal(keepsChoice(control('menuitemradio', { checked: 'true' })), true)
  assert.equal(keepsChoice(control('button', { pressed: true })), true)
  assert.equal(keepsChoice(control('radio', { checked: 'false' })), false)
  // A checked checkbox or switch, for example "Built on Kiln", must toggle.
  assert.equal(keepsChoice(control('checkbox', { checked: 'true' })), false)
  assert.equal(keepsChoice(control('input:checkbox', { checked: 'true' })), false)
  assert.equal(keepsChoice(control('switch', { checked: 'true' })), false)
  assert.equal(keepsChoice(control('menuitemcheckbox', { checked: 'true' })), false)
})

test('the keys of the sidebar: ⌘K, ⌘B, and ⌘K after ⌘B hides the sidebar', () => {
  assert.deepEqual(
    KEYS.map(([, keys]) => [keys].flat().join(' then ')),
    ['ControlOrMeta+k', 'ControlOrMeta+b', 'ControlOrMeta+b then ControlOrMeta+k'],
  )
})

test('a control that a click acts on must not show the arrow cursor', () => {
  for (const role of ['button', 'link', 'tab', 'switch', 'checkbox', 'radio', 'summary', 'select'])
    assert.equal(
      arrowCursor({ role, cursor: 'default' }),
      'shows the arrow cursor, not the pointer',
      role,
    )
  assert.equal(
    arrowCursor({ role: 'input:checkbox', cursor: 'auto' }),
    'shows the arrow cursor, not the pointer',
  )
  for (const role of ['treeitem', 'input:radio', 'input:button', 'input:submit', 'input:reset'])
    assert.equal(
      arrowCursor({ role, cursor: 'default' }),
      'shows the arrow cursor, not the pointer',
    )
  assert.equal(arrowCursor({ role: 'button', cursor: 'pointer' }), null)
  // A control with its own cursor keeps it: a grab handle, a resize handle.
  assert.equal(arrowCursor({ role: 'button', cursor: 'grab' }), null)
  // A text field shows the text cursor, and a menu item the arrow, as in a native menu.
  assert.equal(arrowCursor({ role: 'input:text', cursor: 'auto' }), null)
  assert.equal(arrowCursor({ role: 'menuitem', cursor: 'default' }), null)
  assert.equal(arrowCursor({ role: 'option', cursor: 'default' }), null)
})

test('the cursor problem joins the result of the click, and keeps the controls that it opened', () => {
  const opened = [{ nth: 0, role: 'menuitem', name: 'Copy' }]
  const arrow = { role: 'button', cursor: 'default' }
  const pointer = { role: 'button', cursor: 'pointer' }
  assert.deepEqual(withCursor({ pass: true, reason: 'menu', opened }, arrow), {
    pass: false,
    reason: 'shows the arrow cursor, not the pointer',
    opened,
  })
  assert.deepEqual(withCursor({ pass: false, reason: 'no visible effect' }, arrow), {
    pass: false,
    reason: 'no visible effect; shows the arrow cursor, not the pointer',
  })
  assert.deepEqual(withCursor({ pass: true, reason: 'menu', opened }, pointer), {
    pass: true,
    reason: 'menu',
    opened,
  })
})

test('each screen is in one shard, and the shards have about the same size', () => {
  for (const count of [1, 2, 6, 10]) {
    const shards = Array.from({ length: count }, (_, i) => shardOf(SCREENS, i + 1, count))
    assert.deepEqual(shards.flat().sort(), [...SCREENS].sort())
    for (const shard of shards) assert.ok(shard.length > 0)
  }
  assert.deepEqual(readArgs(['--shard', '2/6']).screens, shardOf(SCREENS, 2, 6))
  assert.throws(() => readArgs(['--shard', '7/6']), /--shard must be/)
  assert.throws(() => readArgs(['--screen', 'Inbox', '--shard', '2/2']), /has no screen/)
})
