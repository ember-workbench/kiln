// The landing page draws the stack list and names its parts. Each word here is in the source of the
// app and on the page, so a change of one that makes the other wrong fails this test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const html = readFileSync(join(root, 'docs/site/index.html'), 'utf8')
const page = html
  .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
const source = ['app/app', 'packages']
  .flatMap(folder => readdirSync(join(root, folder), { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile() && /\.g?ts$/.test(entry.name))
  .filter(entry => !/node_modules|\/(dist|tests?)(\/|$)/.test(entry.parentPath))
  .map(entry => readFileSync(join(entry.parentPath, entry.name), 'utf8'))
  .join('\n')

const labels = [
  ...['Stacks', 'Tree', 'Cards', 'Graph', 'Draft', 'Up to date'],
  ...['Review required', 'Approved', 'Checks run', 'Checks pass', 'Checks fail', 'Needs restack'],
]
for (const label of labels)
  test(`"${label}" is in the app and on the landing page`, () => {
    assert.ok(source.includes(label), 'the app')
    assert.ok(page.includes(label), 'the page')
  })

test('the drawing gives a stack the name of its plan, then its repo, number and base', () => {
  assert.match(page, /Lattice plan\s+ember-lattice, stack #12 into main/)
  assert.doesNotMatch(page, /Stack #12/)
})

test('the main button of the drawing merges the lowest pull request that is ready', () => {
  assert.match(html, /<span class="pb">Merge #224<\/span>/)
})

test('the drawing gives a good state no colour', () => {
  for (const word of ['Approved', 'Checks pass', 'Up to date'])
    assert.doesNotMatch(
      html,
      new RegExp(`class="r (ok|wa|no)"(?:(?!</span>)[\\s\\S])*${word}`),
      word,
    )
})

test('the share image has the title of the page in its text, and it is in the site', () => {
  const [, title] = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)
  const [, alt] = /property="og:image:alt"\s+content="([^"]*)"/.exec(html)
  const [, file] = /property="og:image" content="[^"]*\/([^"/]+)"/.exec(html)
  assert.ok(
    alt.includes(
      title
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    ),
    alt,
  )
  // The width and the height are in bytes 16 to 23 of a PNG.
  const png = readFileSync(join(root, 'docs/site', file))
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630])
})
