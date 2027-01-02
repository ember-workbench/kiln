#!/usr/bin/env node
// `pnpm gate`: each check that CI runs. CI (ci.yml) runs the same steps with this script, in parts
// (`PARTS`): one job for each part, and one job for each shard of a part in `SHARDS`.
//
//   pnpm gate                               # all the steps
//   pnpm gate --from lint                   # from one step to the end
//   pnpm gate --part demo                   # the steps of one part, as a job of CI
//   pnpm gate --part controls --shard 2/6   # one shard of a part
//
// Each step must pass. The script stops at the first step that fails, and prints a summary.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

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
  // The engine for a host app: its styles stay in it, and each page opens in the test host.
  ['engine', 'pnpm --filter @kiln-ts/engine test && pnpm --filter kiln-engine-host test'],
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

/**
 * The parts of the gate in CI. Each step is in one part or more: the union of the parts is the
 * whole gate (gate.test.mjs checks it, and that ci.yml runs each part and each shard).
 * `controls` and `demo` need dist-site, which the part `site` makes.
 */
export const PARTS = Object.freeze({
  static: ['format', 'copies', 'lint', 'typecheck', 'guide-ember'],
  unit: ['migrations', 'unit'],
  site: ['build', 'pwa', 'guide', 'engine', 'site'],
  controls: ['controls'],
  demo: ['screens', 'interviews'],
  ember: ['ember'],
})

/** The parts that CI splits, and the count of their shards. */
export const SHARDS = Object.freeze({ controls: 6, ember: 3 })

/**
 * A part with no build step that reads the build of a package (`dist` of @kiln/test-support)
 * makes it first. It is not a check, so it is not a step.
 */
export const PREPARE = Object.freeze({
  static: "pnpm --filter './packages/*' --if-present build",
  ember: "pnpm --filter './packages/*' --if-present build",
})

/** `2/6` as [2, 6]. */
export function readShard(text) {
  const [, index, count] = /^([1-9]\d*)\/([1-9]\d*)$/.exec(text ?? '')?.map(Number) ?? []
  if (!index || index > count) throw new Error(`--shard must be <n>/<count>, not ${text}`)
  return [index, count]
}

/** The steps of a part, with the shard in the command of a part that CI splits. */
export function stepsOf(part, shard) {
  if (!Object.hasOwn(PARTS, part))
    throw new Error(`gate: no part ${part}; the parts are ${Object.keys(PARTS).join(', ')}`)
  const steps = STEPS.filter(([name]) => PARTS[part].includes(name))
  if (shard === undefined) return steps
  if (!Object.hasOwn(SHARDS, part)) throw new Error(`gate: the part ${part} has no shards`)
  readShard(shard)
  return steps.map(([name, command]) => [
    name,
    name === 'ember' ? `KILN_EMBER_SHARD=${shard} ${command}` : `${command} --shard ${shard}`,
  ])
}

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
  const { values } = parseArgs({
    options: { from: { type: 'string' }, part: { type: 'string' }, shard: { type: 'string' } },
  })
  if (values.part === undefined && values.shard !== undefined)
    throw new Error('gate: --shard needs --part')
  if (values.part !== undefined && values.from !== undefined)
    throw new Error('gate: give --part or --from, not the two')
  const steps =
    values.part === undefined ? stepsFrom(values.from) : stepsOf(values.part, values.shard)
  const prepare = PREPARE[values.part]
  if (prepare) steps.unshift(['prepare', prepare])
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
