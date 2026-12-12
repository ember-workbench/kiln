import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const config = JSON.parse(
  readFileSync(new URL('../.skillsaw/config.json', import.meta.url), 'utf8'),
)

test('the polish rounds of Kiln commit their report to the repo (FR-22)', () => {
  assert.deepEqual(config.polish, { report: 'repo' })
})
