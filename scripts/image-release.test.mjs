import assert from 'node:assert/strict'
import { test } from 'node:test'
import { releaseCandidate, validateTag } from './image-release.mjs'

const sha = 'a'.repeat(40)
const run = {
  event: 'push',
  conclusion: 'success',
  path: '.github/workflows/release.yml',
  head_sha: sha,
  repository: { full_name: 'joegaudet/kiln' },
  head_repository: { full_name: 'joegaudet/kiln' },
}
const jobs = [
  { name: 'tag', conclusion: 'success' },
  { name: 'app (macos-latest)', conclusion: 'success' },
]

test('a successful tag release selects the exact source commit', () => {
  assert.equal(releaseCandidate(run, jobs, 'joegaudet/kiln'), sha)
})

test('branch runs and unsuccessful releases do not publish', () => {
  assert.equal(
    releaseCandidate(run, [{ name: 'tag', conclusion: 'skipped' }], 'joegaudet/kiln'),
    null,
  )
  for (const conclusion of ['failure', 'cancelled', 'skipped'])
    assert.equal(releaseCandidate({ ...run, conclusion }, jobs, 'joegaudet/kiln'), null)
  assert.equal(releaseCandidate({ ...run, event: 'pull_request' }, jobs, 'joegaudet/kiln'), null)
})

test('foreign repositories, workflow paths and invalid SHAs are rejected', () => {
  for (const change of [
    { head_repository: { full_name: 'someone/fork' } },
    { path: '.github/workflows/other.yml' },
    { head_sha: '--bad-ref' },
  ])
    assert.throws(() => releaseCandidate({ ...run, ...change }, jobs, 'joegaudet/kiln'))
})

test('stable and prerelease tags match the app version and source SHA', () => {
  for (const version of ['0.1.0', '1.2.3-rc.1'])
    assert.deepEqual(validateTag(version, sha, sha, true), { tag: `v${version}`, version, sha })
  assert.throws(() => validateTag('0.1.0', sha, 'b'.repeat(40), true))
  assert.throws(() => validateTag('0.1.0', sha, sha, false))
  for (const version of ['', '01.2.3', '1.2', '1.2.3+build', '1.2.3-01', '$(bad)'])
    assert.throws(() => validateTag(version, sha, sha, true))
})
