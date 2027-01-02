import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { NODE_MAJOR, PARTS, readShard, SHARDS, STEPS, stepsFrom, stepsOf } from './gate.mjs'

test('the gate runs each step in the order of CI', () => {
  assert.deepEqual(
    STEPS.map(([name]) => name),
    [
      'format',
      'copies',
      'migrations',
      'build',
      'pwa',
      'guide',
      'engine',
      'site',
      'controls',
      'screens',
      'interviews',
      'lint',
      'typecheck',
      'unit',
      'ember',
      'guide-ember',
    ],
  )
})

test('the copies step reads the lockfile before the build', () => {
  assert.deepEqual(
    STEPS.find(([name]) => name === 'copies'),
    ['copies', 'node scripts/check-copies.mjs pnpm-lock.yaml'],
  )
})

test('the migrations step checks the migrations of the server on PGlite before the build', () => {
  assert.deepEqual(
    STEPS.find(([name]) => name === 'migrations'),
    ['migrations', 'vitest run server/tests/migrations.test.ts'],
  )
})

test('the pwa step checks the PWA that the build step made', () => {
  assert.deepEqual(
    STEPS.find(([name]) => name === 'pwa'),
    ['pwa', 'node scripts/check-pwa.mjs app/dist'],
  )
})

test('the guide step checks the guide that the build step made', () => {
  assert.deepEqual(
    STEPS.find(([name]) => name === 'guide'),
    ['guide', 'node scripts/check-guide.mjs docs-app/dist'],
  )
})

test('the guide-ember step runs the Ember tests of the guide', () => {
  assert.deepEqual(
    STEPS.find(([name]) => name === 'guide-ember'),
    ['guide-ember', 'pnpm test:guide'],
  )
})

test('the site step builds and checks the site, before the ember step builds the tests into app/dist', () => {
  assert.deepEqual(
    STEPS.find(([name]) => name === 'site'),
    ['site', 'pnpm site'],
  )
})

test('the controls step clicks each control of the demo that the site step built', () => {
  assert.deepEqual(
    STEPS.find(([name]) => name === 'controls'),
    ['controls', 'node scripts/demo-controls.mjs'],
  )
})

test('the screens step checks the screens of the demo after the click test', () => {
  assert.deepEqual(
    STEPS.find(([name]) => name === 'screens'),
    ['screens', 'node scripts/demo-screens.mjs'],
  )
})

test('the interviews step drives the interview flow of the demo in a browser', () => {
  assert.deepEqual(
    STEPS.find(([name]) => name === 'interviews'),
    ['interviews', 'node scripts/demo-interviews.mjs'],
  )
})

test('--from starts at the named step', () => {
  assert.deepEqual(
    stepsFrom('typecheck').map(([name]) => name),
    ['typecheck', 'unit', 'ember', 'guide-ember'],
  )
})

test('--from refuses a step that does not exist', () => {
  assert.throws(() => stepsFrom('deploy'), /no step deploy/)
})

test('the gate needs Node 24', () => {
  assert.equal(NODE_MAJOR, 24)
})

test('each step of the gate is in one part, so CI leaves no check out', () => {
  assert.deepEqual(Object.values(PARTS).flat().sort(), STEPS.map(([name]) => name).sort())
})

const CI = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')

test('ci.yml runs each part of the gate, and each shard of a part one time', () => {
  const plain = [...CI.matchAll(/pnpm gate --part ([a-z]+)$/gm)].map(m => m[1])
  const matrix = [...CI.matchAll(/- \{ part: ([a-z]+)(?:, shard: (\d+\/\d+))? \}/g)].map(m =>
    m[2] ? `${m[1]} ${m[2]}` : m[1],
  )
  const wanted = Object.keys(PARTS).flatMap(part =>
    SHARDS[part]
      ? Array.from({ length: SHARDS[part] }, (_, i) => `${part} ${i + 1}/${SHARDS[part]}`)
      : [part],
  )
  assert.deepEqual([...plain, ...matrix].sort(), wanted.sort())
})

test('the job gate needs each job that runs a part, and runs after a failure', () => {
  const jobs = CI.split(/^ {2}(?=[a-z-]+:$)/m)
  const names = jobs.filter(job => /pnpm gate --part/.test(job)).map(job => job.split(':')[0])
  const gate = jobs.find(job => job.startsWith('gate:'))
  assert.deepEqual(/needs: \[(.*)\]/.exec(gate)[1].split(', ').sort(), names.sort())
  assert.match(gate, /^ {4}if: always\(\) && github\.event\.pull_request\.draft != true$/m)
  assert.ok(gate.includes(`length == ${names.length} and all(.[]; .result == "success")`))
})

test('a shard goes into the command of its step', () => {
  assert.deepEqual(stepsOf('controls', '2/6'), [
    ['controls', 'node scripts/demo-controls.mjs --shard 2/6'],
  ])
  assert.deepEqual(stepsOf('ember', '1/3'), [['ember', 'KILN_EMBER_SHARD=1/3 pnpm test:ember']])
  assert.deepEqual(stepsOf('unit'), [
    ['migrations', 'vitest run server/tests/migrations.test.ts'],
    ['unit', 'pnpm test'],
  ])
  assert.throws(() => stepsOf('unit', '1/2'), /the part unit has no shards/)
  assert.throws(() => stepsOf('deploy'), /no part deploy/)
  for (const text of ['0/6', '7/6', '2', 'a/b', undefined])
    assert.throws(() => readShard(text), /--shard must be/)
})
