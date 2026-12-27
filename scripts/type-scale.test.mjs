// The type scale of the app (finding 8 of the app polish): app.css had 20 text sizes, 11.5, 12.5,
// 13.5 and 14.5 px too. Now each rule of app/app/styles uses one of six tokens.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SIZES } from './demo-screens.mjs'

const STYLES = fileURLToPath(new URL('../app/app/styles/', import.meta.url))
const files = readdirSync(STYLES).filter(name => name.endsWith('.css'))
const cssOf = name => readFileSync(`${STYLES}${name}`, 'utf8')

/** The six tokens of app.css, as [name, px]. */
const tokens = [...cssOf('app.css').matchAll(/(--kiln-text-[a-z]+):\s*([\d.]+)rem;/g)].map(
  ([, name, rem]) => [name, Number(rem) * 16],
)

test('the tokens are six sizes: 12, 13, 14, 16, 20 and 28 px', () => {
  assert.deepEqual(
    tokens.map(([, px]) => px),
    [12, 13, 14, 16, 20, 28],
  )
  assert.deepEqual(
    tokens.map(([, px]) => px),
    SIZES,
  )
})

test('each font size of the styles is a token', () => {
  const names = new Set(tokens.map(([name]) => `var(${name})`))
  const others = files.flatMap(file =>
    [...cssOf(file).matchAll(/^\s*font(?:-size)?:\s*([^;]+);/gm)]
      .filter(([, value]) => !/^(inherit|0)$/.test(value.trim()))
      .filter(([, value]) => ![...names].some(name => value.includes(name)))
      .map(([line]) => `${file}: ${line.trim()}`),
  )
  assert.deepEqual(others, [])
})
