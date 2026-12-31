#!/usr/bin/env node
// `node scripts/demo-interviews.mjs [--site dist-site] [--shots <folder>] [--channel chrome |
//   --executable <path>]`: the end-to-end test of the interviews in the demo (design A of the plan
// "Kiln, pared down"). The site step of the gate builds dist-site first.
//
// The script serves the site on 127.0.0.1 and drives one feature in Chromium, from the start of
// its idea interview to the Stack step: screens A1 to A6 of the design. The agent is the recorded
// interview of the demo (`fakeForeman` of @kiln/host), so the test needs no network and no login.
// With `--shots`, it writes a picture of each screen to that folder.
import { existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium, serve } from './perf.mjs'

const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..')
const LINE = 'Virtual scroll for long lists'
const flat = texts => texts.map(text => text.replace(/\s+/g, ' ').trim())

/** The flow of design A. `check(name, pass, detail)` records one result. */
export async function flow(page, demo, check, shot = async () => {}) {
  const texts = id => page.locator(`[data-test-${id}]`).allInnerTexts().then(flat)
  const tabs = () => texts('kiln-feature-tab')
  const steps = () => texts('kiln-feature-step')
  const approve = async state => {
    await page.getByRole('button', { name: 'Approve' }).click()
    await page.getByText(state, { exact: true }).first().waitFor()
  }
  const same = (name, actual, expected) =>
    check(name, actual.join(' | ') === expected.join(' | '), actual.join(' | '))

  // A1: the sidebar of the demo has Interviews, and the form starts a feature.
  await page.goto(demo)
  await page.getByRole('link', { name: 'Interviews' }).click()
  await page.getByLabel('What do you want to build?').fill(LINE)
  await shot('a1-start')
  await page.getByRole('button', { name: 'Choose the repo and start' }).click()

  // A2: Foreman asks its question, and the feature is at the Idea step.
  await page.getByText('What does a row do when its height changes after it renders?').waitFor()
  same('A2: a new feature is at the Idea step', await steps(), [
    '1 Idea (now)',
    '2 PRD (later)',
    '3 ADRs (later)',
    '4 Stack (later)',
  ])
  same('A2: no document is there', await tabs(), [
    'Idea Not started',
    'PRD Not started',
    'ADRs Not started',
  ])
  same('A2: the sidebar lists the feature with its stage', await texts('kiln-feature-link'), [
    `${LINE} Idea`,
  ])
  await shot('a2-idea')

  // A3: the answer brings the approval of the idea page.
  await page.locator('.kiln-interview-chat textarea').fill('The row keeps its place.')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Approve' }).waitFor()
  check('A3: the idea page waits for an approval', (await tabs())[0] === 'Idea Waits for you')
  await shot('a3-approve')
  await approve('Start the PRD interview')
  check('A3: the approval approves the idea', (await tabs())[0] === 'Idea Approved')

  // A4: the PRD interview starts from the idea page, and its question is a card with choices.
  await page.getByRole('button', { name: 'Start the PRD interview' }).click()
  const card = page.locator('[data-test-kiln-interview-question]')
  await card.waitFor()
  same('A4: the PRD is the open step', await steps(), [
    '✓ Idea (done)',
    '2 PRD (now)',
    '3 ADRs (later)',
    '4 Stack (later)',
  ])
  same(
    'A4: the question card has the three choices',
    flat(await card.locator('[data-test-kiln-interview-choice]').allInnerTexts()),
    [
      '1 A row of the estimated height, then the real row',
      '2 A skeleton row',
      '3 Nothing: measure before the first paint',
    ],
  )
  await shot('a4-prd')

  // A5: a choice is the answer. The PRD and its ADR have one approval each.
  await card.getByRole('button', { name: 'A skeleton row' }).click()
  await page.getByRole('button', { name: 'Approve' }).waitFor()
  const answer = (await texts('foreman-turn-body')).at(-2) ?? 'no answer'
  check('A5: the answer in the chat is the choice', answer === 'A skeleton row', answer)
  await shot('a5-adr')
  await approve('PRD Approved')
  await approve('ADRs 1 of 1')
  same('A5: each document is approved', await tabs(), [
    'Idea Approved',
    'PRD Approved',
    'ADRs 1 of 1',
  ])

  // A6: the feature is ready for the stack, with its three documents.
  same('A6: the Stack is the open step', await steps(), [
    '✓ Idea (done)',
    '✓ PRD (done)',
    '✓ ADRs (done)',
    '4 Stack (now)',
  ])
  await page.getByRole('button', { name: /^4 Stack / }).click()
  await page.locator('[data-test-kiln-feature-document]').first().waitFor()
  same('A6: the Stack step lists the documents', await texts('kiln-feature-document'), [
    'Idea docs/ideas/2026-12-16-virtual-scroll/index.html Approved',
    'PRD docs/prd/2026-12-16-virtual-scroll/index.html Approved',
    'ADR docs/adr/0004-scroll-anchor/index.html Approved',
  ])
  same('A6: the sidebar shows the feature as ready', await texts('kiln-feature-link'), [
    `${LINE} Ready`,
  ])
  await shot('a6-feature')
}

async function main() {
  const { values } = parseArgs({
    options: {
      site: { type: 'string', default: join(ROOT, 'dist-site') },
      shots: { type: 'string' },
      channel: { type: 'string', default: 'chrome' },
      executable: { type: 'string' },
    },
  })
  const site = resolve(values.site)
  if (!existsSync(join(site, 'demo', 'index.html')))
    throw new Error(`No demo in ${site}. Run: pnpm site`)
  if (values.shots) mkdirSync(values.shots, { recursive: true })
  const { server, origin } = await serve(site)
  const browser = await chromium().launch(
    values.executable ? { executablePath: values.executable } : { channel: values.channel },
  )
  let checked = 0
  let failed = 0
  const check = (name, pass, detail = '') => {
    checked++
    if (pass) return
    failed++
    console.log(`FAIL ${name}${detail ? `: ${detail}` : ''}`)
  }
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(15_000)
    const shot = async name => {
      if (values.shots) await page.screenshot({ path: join(values.shots, `${name}.png`) })
    }
    await flow(page, `${origin}/demo/`, check, shot).catch(error =>
      check('the flow ran to the end', false, error.message.split('\n')[0]),
    )
  } finally {
    await browser.close()
    server.close()
  }
  console.log(`interview checks: ${checked}, pass: ${checked - failed}, fail: ${failed}`)
  if (failed > 0) process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
