import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const config = JSON.parse(
  readFileSync(new URL('../.skillsaw/config.json', import.meta.url), 'utf8'),
)

test('the polish rounds of Kiln commit their report to the repo (FR-22)', () => {
  assert.deepEqual(config.polish, { report: 'repo' })
})

const RUNGS = ['patch', 'fix', 'win', 'feature']

test('the change ladder has four rungs, and a size limit that tests do not count', () => {
  const { ladder } = config
  assert.deepEqual(Object.keys(ladder.rungs), RUNGS)
  assert.deepEqual([ladder.limits.lines, ladder.limits.files], [200, 10])
  for (const glob of ['**/tests/**', '**/*.test.*', 'pnpm-lock.yaml'])
    assert.ok(ladder.limits.ignore.includes(glob), glob)
  assert.equal(ladder.rungs.patch.polish, 'none')
  assert.equal(ladder.rungs.fix.test, 'repro')
  assert.equal(ladder.rungs.win.changeset, true)
  assert.ok(Array.isArray(ladder.rungs.feature.chain))
  assert.equal(ladder.label, 'rung:{rung}')
})

test('a database or auth change is at least a win; a dependency, a decision, a process or the size make a feature', () => {
  const to = Object.fromEntries(config.ladder.raise.map(rule => [rule.id, rule.to]))
  assert.deepEqual(to, {
    database: 'win',
    auth: 'win',
    dependency: 'feature',
    decision: 'feature',
    'business-process': 'feature',
    size: 'feature',
  })
  for (const rule of config.ladder.raise) {
    assert.ok(RUNGS.includes(rule.to), rule.id)
    assert.ok(rule.paths || rule.ask || rule.size, `${rule.id} needs paths, ask or size`)
  }
  for (const id of ['database', 'auth'])
    assert.equal(config.ladder.raise.find(rule => rule.id === id).security, 'high')
})

test('the owner of the deploys is a GitHub login', () => {
  assert.equal(config.deploy.owner, 'joegaudet')
  assert.equal(config.deploy.repo, 'joegaudet/kiln')
})

test('each item of a release checklist blocks the flag step', () => {
  for (const [name, target] of Object.entries(config.deploy.targets))
    for (const item of [...config.deploy.checklist.release, ...target.checklist.release])
      assert.notEqual(item.blocking, false, `${name}: ${item.id}`)
})
