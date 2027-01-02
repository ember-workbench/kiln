import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scoped, withoutSchemes } from './scoped.mjs'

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
  test(`the rule ${css} stays in the engine`, async () => assert.equal(await scoped(css), expected))

test('the theme of Formwright follows the colors of Kiln, and not the system', async () => {
  const theme = `:root, [data-fw-scheme='light'] { color-scheme: light; --fw-gap: 1rem }
@media (prefers-color-scheme: dark) { :root:not([data-fw-scheme='light']) { --fw-bg: #000 } }
[data-fw-scheme='dark'] { --fw-bg: #000 }
.fw-input { a: b }
@media (prefers-reduced-motion: reduce) { .fw-input { c: d } }`
  assert.equal(
    (await scoped(withoutSchemes(theme))).replace(/\s+/g, ' '),
    '[data-kiln-root] { --fw-gap: 1rem } :where([data-kiln-root]) .fw-input { a: b } ' +
      '@media (prefers-reduced-motion: reduce) { :where([data-kiln-root]) .fw-input { c: d } }',
  )
})
