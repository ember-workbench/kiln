// Runs scripts/qa-local.sh in a copy of the repo, with fake docker and volta in PATH.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** A copy of the repo with the script, and a bin folder whose tools log their arguments. */
function sandbox({ envFile = false, dockerFails = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'qa-local-sh-'))
  mkdirSync(join(dir, 'repo/scripts'), { recursive: true })
  mkdirSync(join(dir, 'bin'))
  copyFileSync(new URL('./qa-local.sh', import.meta.url), join(dir, 'repo/scripts/qa-local.sh'))
  writeFileSync(join(dir, 'repo/compose.local.yaml'), 'services: {}\n')
  if (envFile) writeFileSync(join(dir, 'repo/.env.local'), "LUMBERYARD_DIR='/x'\n")
  const log = join(dir, 'calls.log')
  for (const [tool, code] of [
    ['docker', dockerFails ? 1 : 0],
    ['volta', 0],
  ]) {
    const path = join(dir, 'bin', tool)
    writeFileSync(path, `#!/bin/sh\necho "${tool} $*" >> "${log}"\nexit ${code}\n`)
    chmodSync(path, 0o755)
  }
  const run = (...args) =>
    spawnSync('bash', [join(dir, 'repo/scripts/qa-local.sh'), ...args], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${join(dir, 'bin')}:/usr/bin:/bin` },
    })
  const calls = () => {
    try {
      return readFileSync(log, 'utf8').trim().split('\n')
    } catch {
      return []
    }
  }
  return { run, calls, done: () => rmSync(dir, { recursive: true, force: true }) }
}

test('--cleanup removes the callback URLs also when the stack has no .env.local', () => {
  const box = sandbox({ dockerFails: true })
  try {
    const result = box.run('--cleanup')
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(
      box.calls().filter(call => call.startsWith('docker')),
      [],
      'no docker compose call without .env.local',
    )
    assert.ok(
      box.calls().includes('volta run --node 24.11.1 node scripts/qa-local-github.mjs --remove'),
      box.calls().join('\n'),
    )
  } finally {
    box.done()
  }
})

test('--down stops the stack with its .env.local, and --wipe deletes the data', () => {
  const box = sandbox({ envFile: true })
  try {
    assert.equal(box.run('--down', '--wipe').status, 0)
    const [call] = box.calls()
    assert.match(
      call,
      /^docker compose --env-file .*\/repo\/\.env\.local -f .*\/repo\/compose\.local\.yaml down -v$/,
    )
  } finally {
    box.done()
  }
})

test('an option that needs a value says so', () => {
  const box = sandbox()
  try {
    const result = box.run('--index')
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /--index needs a value/)
  } finally {
    box.done()
  }
})
