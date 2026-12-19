import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateTag } from './image-release.mjs'

const sha = 'a'.repeat(40)

test('stable and prerelease tags select the exact app version and commit', () => {
  for (const version of ['0.4.0', '1.2.3-rc.1'])
    assert.deepEqual(validateTag(`v${version}`, version, sha, sha, true), {
      tag: `v${version}`,
      sha,
    })
})

test('reject a tag that does not match the app version, source commit or main', () => {
  assert.throws(() => validateTag('v0.5.0', '0.4.0', sha, sha, true))
  assert.throws(() => validateTag('v0.4.0', '0.4.0', sha, 'b'.repeat(40), true))
  assert.throws(() => validateTag('v0.4.0', '0.4.0', sha, sha, false))
  for (const version of ['', '01.2.3', '1.2', '1.2.3+build', '1.2.3-01', '$(bad)'])
    assert.throws(() => validateTag(`v${version}`, version, sha, sha, true))
})
