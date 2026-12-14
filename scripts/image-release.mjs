// Resolve a workflow_run to reviewed release code before giving any job package-write access.
// Jobs API: https://docs.github.com/en/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run-attempt
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SHA = /^[a-f0-9]{40}$/
// Build metadata is excluded: '+' cannot appear in a Docker tag.
const VERSION =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/

export function releaseCandidate(run, jobs, repository) {
  if (run.event !== 'push' || run.conclusion !== 'success') return null
  if (run.repository?.full_name !== repository || run.head_repository?.full_name !== repository)
    throw new Error('Release run must belong to this repository')
  if (run.path !== '.github/workflows/release.yml' || !SHA.test(run.head_sha))
    throw new Error('Unexpected release workflow or source SHA')
  // On main the tag job is skipped. Do not infer tag events from head_branch, which is not a ref.
  if (!jobs.some(job => job.name === 'tag' && job.conclusion === 'success')) return null
  return run.head_sha
}

export function validateTag(version, sha, tagSha, onMain) {
  if (!VERSION.test(version) || `v${version}`.length > 128)
    throw new Error('App version must be a SemVer usable as a Docker tag')
  if (!SHA.test(sha) || tagSha !== sha)
    throw new Error('Release tag does not match the source commit')
  if (!onMain) throw new Error('Release commit is not on main')
  return { tag: `v${version}`, version, sha }
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim()

function main() {
  const { workflow_run: run } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const repository = process.env.GITHUB_REPOSITORY
  if (!Number.isSafeInteger(run.id) || !Number.isSafeInteger(run.run_attempt))
    throw new Error('Invalid source run ID or attempt')
  const pages = JSON.parse(
    gh(
      'api',
      '--paginate',
      '--slurp',
      `repos/${repository}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`,
    ),
  )
  const sha = releaseCandidate(
    run,
    pages.flatMap(page => page.jobs),
    repository,
  )
  if (!sha) {
    appendFileSync(process.env.GITHUB_OUTPUT, 'publish=false\n')
    console.log('Not a successful tagged release; no artifacts to publish.')
    return
  }
  const { version } = JSON.parse(git('show', `${sha}:app/package.json`))
  // Validate the version before using it in a Git ref or CLI argument.
  validateTag(version, sha, sha, true)
  const tagSha = git('rev-parse', '--verify', `refs/tags/v${version}^{commit}`)
  const onMain = spawnSync('git', ['merge-base', '--is-ancestor', sha, 'origin/main']).status === 0
  const release = validateTag(version, sha, tagSha, onMain)
  const published = JSON.parse(
    gh('release', 'view', release.tag, '--repo', repository, '--json', 'tagName,isDraft'),
  )
  if (published.isDraft || published.tagName !== release.tag)
    throw new Error('Expected a published GitHub release for this tag')
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `publish=true\ntag=${release.tag}\nversion=${release.version}\nsha=${release.sha}\n`,
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
