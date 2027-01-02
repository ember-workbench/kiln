import { test } from 'node:test'
import assert from 'node:assert/strict'
import { APPS, isSignInUrl, syncCallbacks } from './qa-local-github.mjs'
import { CALLBACKS } from './qa-local-smoke.mjs'

/** An in-memory settings page of a GitHub App. `gates` are the sign-in pages to show first. */
function fakePage({ rows = [], gates = [] } = {}) {
  const calls = []
  let saved = [...rows]
  let draft = [...rows]
  let at = 'about:blank'
  const queue = [...gates]
  return {
    calls,
    saved: () => saved,
    async goto(url) {
      calls.push(['goto', url])
      at = queue.shift() ?? url
    },
    async url() {
      return at
    },
    async waitForUrl(part) {
      calls.push(['waitForUrl', part])
      at = `https://github.com/${part}`
    },
    async readCallbacks() {
      draft = [...saved]
      return [...draft]
    },
    async addCallback(url) {
      calls.push(['add', url])
      draft.push(url)
    },
    async deleteCallback(url) {
      calls.push(['delete', url])
      draft = draft.filter(row => row !== url)
    },
    async save() {
      calls.push(['save'])
      const gate = queue.shift()
      if (gate) at = gate
      else saved = [...draft]
    },
  }
}

const SLUG = 'kiln-github'
const SETTINGS = `https://github.com/settings/apps/${SLUG}`
const PROD = [
  'https://ember-workbench.dev/kiln/app/',
  'https://kiln-api.ember-workbench.dev/benchdog/callback ',
]
const LOCAL = APPS[SLUG]
const quiet = () => {}

test('APPS are the callback URLs of the smoke script, for each App', () => {
  assert.deepEqual(APPS, {
    'kiln-github': [CALLBACKS.pwa, CALLBACKS.benchdog],
    'lumberyard-kb': [CALLBACKS.lumberyard],
  })
})

test('isSignInUrl knows the sign-in, 2FA and sudo pages of GitHub', () => {
  for (const url of [
    'https://github.com/login?return_to=x',
    'https://github.com/sessions/two-factor/app',
    'https://github.com/sessions/sudo',
  ])
    assert.equal(isSignInUrl(url), true, url)
  assert.equal(isSignInUrl(SETTINGS), false)
})

test('syncCallbacks adds only the missing URLs, saves once and keeps the others', async () => {
  const page = fakePage({ rows: [...PROD, LOCAL[1]] })
  const result = await syncCallbacks({ page, slug: SLUG, want: LOCAL, log: quiet })
  assert.deepEqual(result, { added: [LOCAL[0]], removed: [] })
  assert.deepEqual(page.saved(), [...PROD, LOCAL[1], LOCAL[0]])
  assert.deepEqual(
    page.calls.filter(([kind]) => kind === 'add' || kind === 'save'),
    [['add', LOCAL[0]], ['save']],
  )
})

test('syncCallbacks saves nothing when each URL is there (a trailing space counts as the same)', async () => {
  const page = fakePage({ rows: [...PROD, `${LOCAL[0]} `, LOCAL[1]] })
  const result = await syncCallbacks({ page, slug: SLUG, want: LOCAL, log: quiet })
  assert.deepEqual(result, { added: [], removed: [] })
  assert.equal(
    page.calls.some(([kind]) => kind === 'save'),
    false,
  )
})

test('syncCallbacks waits for the person on a sign-in page, then goes on', async () => {
  const page = fakePage({ rows: PROD, gates: ['https://github.com/login?return_to=x'] })
  const messages = []
  await syncCallbacks({ page, slug: SLUG, want: LOCAL, log: m => messages.push(m) })
  assert.deepEqual(page.saved(), [...PROD, ...LOCAL])
  assert.ok(
    page.calls.some(([kind, part]) => kind === 'waitForUrl' && part === `settings/apps/${SLUG}`),
  )
  assert.match(messages.join('\n'), /Sign in to GitHub in the cmux browser pane/)
})

test('syncCallbacks starts again when GitHub asks for the password at the save (sudo)', async () => {
  const page = fakePage({ rows: PROD, gates: [SETTINGS, 'https://github.com/sessions/sudo'] })
  await syncCallbacks({ page, slug: SLUG, want: LOCAL, log: quiet })
  assert.deepEqual(page.saved(), [...PROD, ...LOCAL])
  assert.equal(page.calls.filter(([kind]) => kind === 'save').length, 2)
})

test('syncCallbacks with remove deletes the local URLs and keeps the production URLs', async () => {
  const page = fakePage({ rows: [...PROD, ...LOCAL] })
  const result = await syncCallbacks({ page, slug: SLUG, want: LOCAL, remove: true, log: quiet })
  assert.deepEqual(result, { added: [], removed: LOCAL })
  assert.deepEqual(page.saved(), PROD)
})

test('syncCallbacks fails when the saved page does not have the URLs', async () => {
  const page = fakePage({ rows: PROD })
  page.save = async () => {}
  await assert.rejects(
    syncCallbacks({ page, slug: SLUG, want: LOCAL, log: quiet }),
    /kiln-github: after the save, the callback URLs still lack https:\/\/kiln.test\//,
  )
})
