// Image releases use the same version tag and main ancestry rules as the desktop release.
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SHA = /^[a-f0-9]{40}$/
// Docker tags cannot contain SemVer build metadata (+).
const VERSION =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/

export function validateTag(tag, version, sha, tagSha, onMain) {
  if (!VERSION.test(version) || tag.length > 128 || tag !== `v${version}`)
    throw new Error('Release tag must match the app version and be usable as a Docker tag')
  if (!SHA.test(sha) || tagSha !== sha)
    throw new Error('Release tag does not match the source commit')
  if (!onMain) throw new Error('Release commit is not on main')
  return { tag, sha }
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()

function main() {
  const tag = process.env.GITHUB_REF_NAME ?? ''
  const { version } = JSON.parse(readFileSync('app/package.json', 'utf8'))
  const sha = git('rev-parse', 'HEAD')
  validateTag(tag, version, sha, sha, true)
  const tagSha = git('rev-parse', '--verify', `refs/tags/${tag}^{commit}`)
  const onMain = spawnSync('git', ['merge-base', '--is-ancestor', sha, 'origin/main']).status === 0
  const release = validateTag(tag, version, sha, tagSha, onMain)
  appendFileSync(process.env.GITHUB_OUTPUT, `tag=${release.tag}\nsha=${release.sha}\n`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
