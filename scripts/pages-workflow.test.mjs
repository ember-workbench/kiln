// The shape of .github/workflows/pages.yml: the site deploys only after CI passed on main, and
// only when `pnpm ship site --check` finds a change and a deploy checklist with no open item.
// The test reads the text, because the repo root has no YAML parser.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const pages = read('.github/workflows/pages.yml')
const ci = read('.github/workflows/ci.yml')

/** The text of one job: from `  <name>:` to the next job or the end. */
function job(name) {
  const start = pages.search(new RegExp(`^  ${name}:$`, 'm'))
  assert.notEqual(start, -1, `pages.yml has no job ${name}`)
  const rest = pages.slice(start + 1)
  const end = rest.search(/^ {2}[\w-]+:$/m)
  return end === -1 ? rest : rest.slice(0, end)
}

test('pages.yml runs after a CI run of main, or by hand', () => {
  assert.match(ci, /^name: ci$/m)
  assert.match(
    pages,
    /^ {2}workflow_run:\n {4}workflows: \[ci\]\n {4}types: \[completed\]\n {4}branches: \[main\]$/m,
  )
  assert.match(pages, /^ {2}workflow_dispatch:$/m)
  assert.match(pages, /^ {6}answers:$/m)
  assert.doesNotMatch(pages, /^ {2}push:/m, 'ship decides which change deploys, not a push')
  assert.doesNotMatch(pages, /^ {4}paths:/m, 'the paths of the site target are the one list')
})

test('the preflight job runs the deploy checklist of the site with least permissions', () => {
  const preflight = job('preflight')
  assert.match(preflight, /github\.event\.workflow_run\.conclusion == 'success'/)
  assert.match(preflight, /github\.event\.workflow_run\.event == 'push'/)
  assert.match(
    preflight,
    /github\.event\.workflow_run\.head_repository\.full_name == github\.repository/,
  )
  assert.match(preflight, /ref: \$\{\{ github\.event\.workflow_run\.head_sha \|\| github\.sha \}\}/)
  assert.match(preflight, /fetch-depth: 0/)
  assert.match(preflight, /node scripts\/ship\.mjs "\$\{args\[@\]\}"/)
  assert.match(preflight, /args=\(site --check --ci --rung auto/)
  assert.match(preflight, /--json/)
  assert.match(preflight, /GH_TOKEN: \$\{\{ github\.token \}\}/)
  assert.match(preflight, /deploy: \$\{\{ steps\.ship\.outputs\.deploy \}\}/)
  assert.doesNotMatch(preflight, /: write$/m, 'the preflight job writes nothing')
})

test('an input of a dispatch reaches the shell only through the environment', () => {
  for (const runBlock of pages.match(/run: \|[\s\S]*?(?=\n {6}- |\n {2}\w|$)/g) ?? [])
    assert.doesNotMatch(runBlock, /\$\{\{\s*(inputs|github\.event)\./, runBlock)
  assert.match(job('preflight'), /ANSWERS: \$\{\{ inputs\.answers \}\}/)
})

test('the deploy job needs the preflight job, and skips when the site did not change', () => {
  const deploy = job('deploy')
  assert.match(deploy, /needs: preflight/)
  assert.match(deploy, /if: needs\.preflight\.outputs\.deploy == 'true'/)
  assert.match(deploy, /ref: \$\{\{ needs\.preflight\.outputs\.sha \}\}/)
  assert.match(deploy, /pages: write/)
  assert.match(deploy, /id-token: write/)
  assert.match(deploy, /- run: pnpm site/)
  assert.match(deploy, /actions\/deploy-pages@/)
})
