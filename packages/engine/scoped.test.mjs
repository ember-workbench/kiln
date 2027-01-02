import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scoped } from './scoped.mjs'

const cases = [
  ['body { a: b }', '[data-kiln-root] { a: b }'],
  [':root { a: b }', '[data-kiln-root] { a: b }'],
  [':where(:root) { a: b }', ':where([data-kiln-root]) { a: b }'],
  [':root:not(.dark) { a: b }', '[data-kiln-root]:not(.dark *) { a: b }'],
  ['.dark { a: b }', ':where(.dark) [data-kiln-root] { a: b }'],
  [':where(.dark) { a: b }', ':where(.dark [data-kiln-root]) { a: b }'],
  ['.dark .kiln-nav { a: b }', '.dark .kiln-nav { a: b }'],
  ['.kiln-nav a { a: b }', '.kiln-nav a { a: b }'],
  ['a:hover { a: b }', ':where([data-kiln-root]) a:hover { a: b }'],
  ['@keyframes x { from { a: b } }', '@keyframes x { from { a: b } }'],
  ['@media print { a { a: b } }', '@media print { :where([data-kiln-root]) a { a: b } }'],
]

for (const [css, expected] of cases)
  test(`the rule ${css} stays in the engine`, async () =>
    assert.equal(await scoped(css), expected))
