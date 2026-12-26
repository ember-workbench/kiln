import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STEPS, stepsFrom, NODE_MAJOR } from './gate.mjs'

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
