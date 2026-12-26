#!/usr/bin/env node
// `pnpm gate`: each check that CI runs, in the order that CI runs them. CI (ci.yml) runs this
// script and nothing else, so the local gate and CI are the same.
//
//   pnpm gate                  # all the steps
//   pnpm gate --from lint      # from one step to the end
//
// Each step must pass. The script stops at the first step that fails, and prints a summary.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const STEPS = [
  ['format', 'pnpm format:check'],
  // One copy of Switchyard ember and of Harnessed core (rebuild plan FR-1).
  ['copies', 'node scripts/check-copies.mjs pnpm-lock.yaml'],
  // The migrations of the Kiln server on an empty PGlite: up, again, down and up (Tracker WI-4).
  ['migrations', 'vitest run server/tests/migrations.test.ts'],
  ['build', 'pnpm build'],
  // The production build of the PWA, before the ember step builds the tests into app/dist.
  ['pwa', 'node scripts/check-pwa.mjs app/dist'],
  // The guide for /kiln/guide/: its rootURL, and each file that its page loads.
  ['guide', 'node scripts/check-guide.mjs docs-app/dist'],
  // The site (scripts/site.mjs): the demo and the stories, then the page, the PWA of the build
  // step and the knowledge base in dist-site, and the check of its links.
  ['site', 'pnpm site'],
  // The click test of the demo (three-pane plan TP-9): each control of each screen has an effect.
  ['controls', 'node scripts/demo-controls.mjs'],
  // The screen check of the demo (TP-11): no empty screen or tab bar, and the content uses the
  // width of the centre pane at 1440 and 2560 px, on each screen and each pull request page.
  ['screens', 'node scripts/demo-screens.mjs'],
  // The interviews of the demo (design A): one feature goes from its idea to the Stack step.
  ['interviews', 'node scripts/demo-interviews.mjs'],
  ['lint', 'pnpm lint'],
  ['typecheck', 'pnpm typecheck'],
  ['unit', 'pnpm test'],
  ['ember', 'pnpm test:ember'],
  ['guide-ember', 'pnpm test:guide'],
]

/** The steps from the step `from` to the end. All the steps when `from` is undefined. */
export function stepsFrom(from) {
  if (from === undefined) return STEPS
  const index = STEPS.findIndex(([name]) => name === from)
  if (index === -1)
    throw new Error(`gate: no step ${from}; the steps are ${STEPS.map(([n]) => n).join(', ')}`)
  return STEPS.slice(index)
}

/** ESLint and Electron need Node 24. */
export const NODE_MAJOR = 24

function main() {
  const major = Number(process.versions.node.split('.')[0])
  if (major < NODE_MAJOR) {
    console.error(`gate: Node ${process.versions.node}; use Node ${NODE_MAJOR}`)
    process.exit(1)
  }
  const fromArg = process.argv.indexOf('--from')
  const steps = stepsFrom(fromArg === -1 ? undefined : process.argv[fromArg + 1])
  const results = []
  for (const [name, command] of steps) {
    console.log(`\n== gate: ${name} (${command})`)
    const started = Date.now()
    const { status } = spawnSync(command, { shell: true, stdio: 'inherit' })
    results.push({ name, ok: status === 0, seconds: Math.round((Date.now() - started) / 1000) })
    if (status !== 0) break
  }
  console.log('\n== gate summary')
  for (const { name, ok, seconds } of results)
    console.log(`${ok ? 'pass' : 'FAIL'}  ${name} (${seconds}s)`)
  const failed = results.some(result => !result.ok)
  if (!failed) console.log('gate: all steps pass')
  process.exit(failed ? 1 : 0)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
