#!/usr/bin/env node
// Adds the callback URLs of the local Q/A stack (compose.local.yaml) to the GitHub Apps, in a
// cmux browser pane. GitHub has no API for the callback URLs of an App, so the script fills the
// settings form of each App as a person does.
//
//   node scripts/qa-local-github.mjs             # add the URLs that are missing
//   node scripts/qa-local-github.mjs --remove    # remove them after the Q/A
//   node scripts/qa-local-github.mjs --surface surface:12   # use a pane that is open
//
// - The pane uses the GitHub session of the cmux browser. When GitHub asks for a sign-in, 2FA or
//   the password (sudo), the script waits for the person in the pane, up to 15 minutes.
// - The script touches only the callback URLs of `APPS`. The production URLs stay.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { CALLBACKS } from './qa-local-smoke.mjs'

/** The callback URLs of the local stack, for each GitHub App. */
export const APPS = {
  'kiln-github': [CALLBACKS.pwa, CALLBACKS.benchdog],
  'lumberyard-kb': [CALLBACKS.lumberyard],
}

const SIGN_IN = [/^https:\/\/github\.com\/login/, /^https:\/\/github\.com\/sessions\//]

/** True on a page where GitHub asks the person to sign in, for 2FA, or for the password. */
export function isSignInUrl(url) {
  return SIGN_IN.some(pattern => pattern.test(url))
}

const MAX_ROUNDS = 3

/** Goes to the settings of the App, and waits for the person while GitHub asks for a sign-in. */
async function openSettings(page, slug, log) {
  await page.goto(`https://github.com/settings/apps/${slug}`)
  if (!isSignInUrl(await page.url())) return
  log(`${slug}: Sign in to GitHub in the cmux browser pane (2FA or the password too, if asked).`)
  await page.waitForUrl(`settings/apps/${slug}`)
}

/** The changes that make the rows match: the URLs to add, or with `remove` the URLs to delete. */
function changesOf(rows, want, remove) {
  const urls = rows.map(row => row.trim())
  return remove
    ? { add: [], del: want.filter(url => urls.includes(url)) }
    : { add: want.filter(url => !urls.includes(url)), del: [] }
}

/** Reads the saved page again, and throws when it does not match `want`. */
async function checkSaved({ page, slug, want, remove, log }) {
  await openSettings(page, slug, log)
  const left = changesOf(await page.readCallbacks(), want, remove)
  const wrong = remove ? left.del : left.add
  if (wrong.length === 0) return
  const verb = remove ? 'have' : 'lack'
  throw new Error(`${slug}: after the save, the callback URLs still ${verb} ${wrong.join(', ')}`)
}

/** Adds and deletes the rows, then saves the form. */
async function applyChanges(page, { add, del }) {
  for (const url of add) await page.addCallback(url)
  for (const url of del) await page.deleteCallback(url)
  await page.save()
}

/**
 * Makes the callback URLs of one App have each URL of `want` (or none of them, with `remove`).
 * Gives the URLs that it added and removed. Throws when the saved page does not match.
 */
export async function syncCallbacks({ page, slug, want, remove = false, log = console.log }) {
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    await openSettings(page, slug, log)
    const { add, del } = changesOf(await page.readCallbacks(), want, remove)
    if (add.length === 0 && del.length === 0) {
      log(`${slug}: the callback URLs are already ${remove ? 'removed' : 'there'}`)
      return { added: [], removed: [] }
    }
    await applyChanges(page, { add, del })
    if (isSignInUrl(await page.url())) {
      log(`${slug}: GitHub asks for the password. Give it in the cmux browser pane.`)
      await page.waitForUrl(`settings/apps/${slug}`)
      continue
    }
    await checkSaved({ page, slug, want, remove, log })
    log(`${slug}: ${remove ? 'removed' : 'added'} ${(remove ? del : add).join(', ')}`)
    return { added: add, removed: del }
  }
  throw new Error(`${slug}: GitHub asked for a sign-in ${MAX_ROUNDS} times. Try again.`)
}

const FIELDS = 'input[name^="integration[application_callback_urls_attributes]"][name$="[url]"]'

/** The settings page of a GitHub App in a cmux browser pane (`cmux browser --surface`). */
export class CmuxGitHubPage {
  #surface
  #run

  constructor(surface, run = args => execFileSync('cmux', args, { encoding: 'utf8' })) {
    this.#surface = surface
    this.#run = run
  }

  /** Opens a new pane. It does not take the focus. */
  static open(url, run = args => execFileSync('cmux', args, { encoding: 'utf8' })) {
    const answer = JSON.parse(run(['--json', 'browser', 'open', url, '--focus', 'false']))
    const surface = answer.surface_ref ?? answer.surface_id
    if (!surface) throw new Error('cmux browser open gave no surface')
    return new CmuxGitHubPage(surface, run)
  }

  get surface() {
    return this.#surface
  }

  #browser(...args) {
    return this.#run(['browser', '--surface', this.#surface, ...args]).trim()
  }

  /** Runs a script in the page. The script gives a JSON string. */
  #eval(script) {
    return JSON.parse(this.#browser('eval', '--script', script))
  }

  #loaded() {
    this.#browser('wait', '--load-state', 'complete', '--timeout-ms', '30000')
  }

  async goto(url) {
    this.#browser('goto', url)
    this.#loaded()
  }

  async url() {
    return this.#browser('get', 'url')
  }

  async waitForUrl(part) {
    this.#browser('wait', '--url-contains', part, '--timeout-ms', String(15 * 60 * 1000))
    this.#loaded()
  }

  async readCallbacks() {
    return this.#eval(
      `JSON.stringify([...document.querySelectorAll('${FIELDS}')].filter(i => i.offsetParent).map(i => i.value))`,
    )
  }

  async addCallback(url) {
    // "Add redirect URI" adds an empty row with a new index. Fill that row.
    const id = this.#eval(`(() => {
      const add = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add redirect URI')
      if (!add) return JSON.stringify(null)
      add.click()
      const empty = [...document.querySelectorAll('${FIELDS}')].filter(i => i.offsetParent && i.value === '')
      return JSON.stringify(empty.at(-1)?.id ?? null)
    })()`)
    if (!id) throw new Error('the page has no "Add redirect URI" button or no new row')
    this.#browser('fill', `#${id}`, url)
  }

  async deleteCallback(url) {
    const done = this.#eval(`(() => {
      const field = [...document.querySelectorAll('${FIELDS}')].find(i => i.offsetParent && i.value.trim() === ${JSON.stringify(url)})
      const button = field?.closest('.input-group')?.querySelector('.js-delete-application-callback-url')
      button?.click()
      return JSON.stringify(Boolean(button))
    })()`)
    if (!done) throw new Error(`the page has no Delete button for ${url}`)
  }

  async save() {
    // The mark is on the old page only, so the wait ends on the page that the save opens.
    const done = this.#eval(`(() => {
      const form = document.querySelector('form[id^="edit_integration_"]')
      const button = form && [...form.querySelectorAll('button, input[type=submit]')].find(b => (b.value || b.textContent).trim() === 'Save changes')
      if (!button) return JSON.stringify(false)
      window.__qaLocalSaving = true
      button.click()
      return JSON.stringify(true)
    })()`)
    if (!done) throw new Error('the page has no "Save changes" button')
    this.#browser(
      'wait',
      '--function',
      "!window.__qaLocalSaving && document.readyState === 'complete'",
      '--timeout-ms',
      '30000',
    )
  }
}

async function main() {
  const { values: args } = parseArgs({
    options: { remove: { type: 'boolean', default: false }, surface: { type: 'string' } },
  })
  const page = args.surface
    ? new CmuxGitHubPage(args.surface)
    : CmuxGitHubPage.open('https://github.com/settings/apps')
  console.log(`qa-local-github: the cmux browser pane is ${page.surface}`)
  for (const [slug, want] of Object.entries(APPS))
    await syncCallbacks({ page, slug, want, remove: args.remove })
  // Close only a pane that this run opened. After an error, the pane stays open to show it.
  if (!args.surface) execFileSync('cmux', ['close-surface', '--surface', page.surface])
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main()
  } catch (error) {
    console.error(`qa-local-github: ${error.message}`)
    process.exit(1)
  }
}
