import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { check } from './workbench-footer/footer.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

// The header, the footer and the shared styles of the site and the guide come from the Ember
// Workbench kit (workbench-footer.json). The check fails after a hand edit of the kit or of a
// written file, or when the kit is old.
test('the Workbench header, footer and styles are current', () => {
  assert.deepEqual(check(ROOT), [])
})
