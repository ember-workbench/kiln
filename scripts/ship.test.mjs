// The tests of `pnpm ship` (scripts/ship.mjs). The pure parts run on the real config. The runs
// use a git repo in a temporary folder and items that call only `test`, `touch` and `echo`, so
// no test calls the network or GitHub.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  blockers,
  expand,
  matchesAny,
  labelPrefix,
  parseArgs,
  planFor,
  recordOf,
  rungOf,
  skipReason,
  UsageError,
} from './ship.mjs'

const SHIP = fileURLToPath(new URL('./ship.mjs', import.meta.url))
const config = JSON.parse(
  readFileSync(new URL('../.skillsaw/config.json', import.meta.url), 'utf8'),
)

test('a glob matches the paths of a target', () => {
  assert.ok(matchesAny('app/app/components/x.gts', ['app/**']))
  assert.ok(matchesAny('app', ['app/**']))
  assert.ok(matchesAny('packages/web/src/pwa.ts', ['packages/*/src/**']))
  assert.ok(!matchesAny('packages/web/tests/pwa.test.ts', ['packages/*/src/**']))
  assert.ok(matchesAny('docs/index.html', ['docs/index.html']))
  assert.ok(!matchesAny('docs/indexXhtml', ['docs/index.html']))
  assert.ok(matchesAny('a/b/c.test.ts', ['**/*.test.*']))
})

test('expand puts the variables in, and keeps an unknown name', () => {
  assert.equal(
    expand('repos/{repo}/commits/{sha}/{x}', { repo: 'o/r', sha: 'abc' }),
    'repos/o/r/commits/abc/{x}',
  )
  assert.equal(expand('\'{"ref":"{sha}"}\'', { sha: 'abc' }), '\'{"ref":"abc"}\'')
})

test('an item applies by rung, by changed path, and by place', () => {
  const db = { id: 'db', when: { paths: ['packages/db/src/migrations.ts'] } }
  const flag = { id: 'flag', when: { rung: 'feature' } }
  const local = { id: 'clean', local: true }
  const ctx = { rung: 'fix', changed: ['app/x.ts'], ci: false }
  assert.equal(skipReason(db, ctx), 'no change triggers it')
  assert.equal(skipReason(db, { ...ctx, changed: ['packages/db/src/migrations.ts'] }), undefined)
  assert.equal(skipReason(db, { ...ctx, changed: null }), undefined, 'unknown changes: it applies')
  assert.equal(skipReason(flag, ctx), 'rung feature and up')
  assert.equal(skipReason(flag, { ...ctx, rung: 'feature' }), undefined)
  assert.equal(skipReason(local, { ...ctx, ci: true }), 'local only')
  assert.equal(skipReason(local, ctx), undefined)
  const lock = { id: 'lock', when: { paths: ['packages/db/**'], run: 'grep ...' } }
  assert.equal(skipReason(lock, ctx, true), undefined, 'the command triggers it')
  assert.equal(skipReason(lock, ctx, false), 'no change triggers it')
  assert.equal(skipReason({ id: 'r', when: { run: 'x' } }, ctx, false), 'no change triggers it')
})

test('the plan of a target joins the shared items and its own items', () => {
  const plan = planFor(config, 'site')
  assert.deepEqual(plan.deployChecklist.map(i => i.id).slice(0, 4), [
    'on-main',
    'clean',
    'in-sync',
    'gate-green',
  ])
  assert.ok(plan.deployChecklist.some(i => i.id === 'pages-source'))
  assert.deepEqual(
    plan.steps.map(s => s.id),
    ['dispatch'],
  )
  assert.deepEqual(
    planFor(config, 'desktop').steps.map(s => s.id),
    ['tag', 'push-tag'],
  )
  assert.throws(() => planFor(config, 'moon'), UsageError)
})

test('the targets are the site, the server, the worker and the desktop app', () => {
  assert.deepEqual(Object.keys(config.deploy.targets), ['site', 'server', 'worker', 'desktop'])
  const server = planFor(config, 'server')
  assert.deepEqual(
    server.steps.map(s => s.id),
    ['migrate', 'railyard'],
  )
  assert.equal(server.steps[0].run, 'pnpm --filter @kiln/server migrate')
  assert.equal(server.target.vars.url, '$KILN_SERVER_URL')
  const local = server.deployChecklist.filter(i => i.local).map(i => i.id)
  assert.ok(local.includes('server-url'))
  assert.ok(local.includes('migration-url'))
  assert.deepEqual(
    planFor(config, 'worker').steps.map(s => s.id),
    ['deploy-worker'],
  )
})

test('the database items of the server apply when a migration or a dependency migration changes', () => {
  const server = planFor(config, 'server')
  const db = ['db-compatible', 'db-snapshot', 'db-down-tested', 'migration-url']
  const items = [...server.deployChecklist, ...server.steps]
  for (const id of [...db, 'migrate']) {
    const item = items.find(i => i.id === id)
    assert.ok(item, id)
    assert.notEqual(item.blocking, false, `${id} blocks`)
    const ctx = { rung: 'patch', ci: false }
    assert.equal(
      skipReason(item, { ...ctx, changed: ['app/x.ts'] }, false),
      'no change triggers it',
    )
    assert.equal(
      skipReason(item, { ...ctx, changed: ['packages/db/src/migrations.ts'] }, false),
      undefined,
    )
    assert.equal(skipReason(item, { ...ctx, changed: ['app/x.ts'] }, true), undefined, id)
    assert.match(item.when.run, /\{since\}/)
  }
})

test('each item of the config has an id, a title, and one of run or ask', () => {
  const all = [
    ...config.deploy.checklist.deploy,
    ...config.deploy.checklist.release,
    ...Object.values(config.deploy.targets).flatMap(t => [
      ...t.checklist.deploy,
      ...t.checklist.release,
      ...t.steps,
    ]),
  ]
  for (const item of all) {
    assert.ok(item.id && item.title, JSON.stringify(item))
    assert.equal(Boolean(item.run) + Boolean(item.ask), 1, item.id)
  }
})

test('each GitHub call of the config names its documentation', () => {
  const all = [
    ...config.deploy.checklist.deploy,
    ...config.deploy.checklist.release,
    ...Object.values(config.deploy.targets).flatMap(t => [
      ...t.checklist.deploy,
      ...t.checklist.release,
      ...t.steps,
    ]),
  ]
  for (const item of all.filter(i => /\bgh api\b/.test(i.run ?? '')))
    assert.match(item.docs ?? '', /^https:\/\/docs\.github\.com\/en\/rest\//, item.id)
  for (const [name, target] of Object.entries(config.deploy.targets))
    if (/\bgh api\b/.test(target.since ?? ''))
      assert.match(target.sinceDocs ?? '', /^https:\/\/docs\.github\.com\/en\/rest\//, name)
})

test('a blocking item that is not done blocks; n/a, accepted and non-blocking items do not', () => {
  const r = (state, blocking) => ({ item: { id: state, blocking }, state })
  const results = [
    r('done'),
    r('n/a'),
    r('accepted'),
    r('not done', false),
    r('no answer'),
    r('not done'),
  ]
  assert.deepEqual(
    blockers(results).map(x => x.state),
    ['no answer', 'not done'],
  )
})

test('the rung of a deploy is the highest rung label of its pull requests; no label is feature', () => {
  assert.equal(rungOf([['rung:fix'], ['rung:patch', 'bug']]), 'fix')
  assert.equal(rungOf([['rung:win'], ['rung:fix']]), 'win')
  assert.equal(rungOf([['rung:fix'], []]), 'feature', 'a commit with no pull request')
  assert.equal(rungOf([['rung:huge']]), 'feature')
  assert.equal(rungOf([]), 'feature')
  assert.equal(rungOf([['size:patch']], 'size:'), 'patch')
  assert.equal(labelPrefix(config), 'rung:')
  assert.equal(labelPrefix({}), 'rung:')
})

test('the record of a deploy: a target replaces the shared commands, and [] records nothing', () => {
  assert.deepEqual(recordOf(config, 'site'), [])
  assert.deepEqual(recordOf(config, 'desktop'), [])
  assert.deepEqual(recordOf(config, 'server'), config.deploy.record)
  assert.deepEqual(recordOf(config, 'worker'), config.deploy.record)
  const [command] = config.deploy.record
  assert.match(command, /gh api repos\/\{repo\}\/deployments --input -/)
  assert.match(command, /"environment":"\{target\}"/)
  assert.match(command, /"ref":"\{sha\}"/)
  assert.match(command, /deployments\/\$id\/statuses -f state=success/)
  assert.deepEqual(config.deploy.recordDocs, [
    'https://docs.github.com/en/rest/deployments/deployments#create-a-deployment',
    'https://docs.github.com/en/rest/deployments/statuses#create-a-deployment-status',
  ])
  for (const name of ['server', 'worker'])
    assert.match(
      config.deploy.targets[name].since,
      new RegExp(`deployments\\?environment=${name}&`),
    )
})

test('the arguments', () => {
  const opts = parseArgs([
    'site',
    '--check',
    '--rung',
    'fix',
    '--answer',
    'pwa-smoke=done',
    '--accept',
    'gate-green',
    '--reason',
    'CI is down',
  ])
  assert.equal(opts.target, 'site')
  assert.equal(opts.stage, 'check')
  assert.equal(opts.rung, 'fix')
  assert.deepEqual(opts.answers, { 'pwa-smoke': 'done' })
  assert.deepEqual(opts.accept, { 'gate-green': 'CI is down' })
  assert.equal(parseArgs(['--rung', 'auto']).rung, 'auto')
  assert.throws(() => parseArgs(['--rung', 'huge']), UsageError)
  assert.throws(() => parseArgs(['--answer', 'x=maybe']), UsageError)
  assert.throws(() => parseArgs(['--accept', 'x']), /needs --reason/)
  assert.throws(() => parseArgs(['a', 'b']), /one target/)
})

// A git repo with two commits, and a config with one target `app`. `since` is the first commit.
function repo(lastFile, deploy = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ship-'))
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd: dir })
    assert.equal(r.status, 0, String(r.stderr))
  }
  git('init', '-q', '-b', 'main')
  git('config', 'user.email', 'test@example.com')
  git('config', 'user.name', 'Test')
  writeFileSync(join(dir, 'README.md'), 'one\n')
  git('add', '.')
  git('commit', '-q', '-m', 'one')
  mkdirSync(join(dir, lastFile, '..'), { recursive: true })
  writeFileSync(join(dir, lastFile), 'two\n')
  git('add', '.')
  git('commit', '-q', '-m', 'two')
  const cfg = {
    deploy: {
      owner: 'the-owner',
      repo: 'o/r',
      checklist: { deploy: [{ id: 'ok', title: 'It is fine', run: 'true' }], release: [] },
      targets: {
        app: {
          title: 'The app',
          paths: ['app/**'],
          since: 'git rev-parse HEAD~1',
          checklist: {
            deploy: [{ id: 'gate', title: 'The gate of {short} passed', run: 'test -f gate-ok' }],
            release: [{ id: 'up', title: 'The app is up', run: 'test -f up-ok' }],
          },
          steps: [
            { id: 'push', title: 'Push {short}', run: 'touch pushed && test ! -f step-fails' },
          ],
        },
      },
      ...deploy,
    },
  }
  writeFileSync(join(dir, 'ship.json'), JSON.stringify(cfg))
  return dir
}

function ship(dir, args, env = {}) {
  const r = spawnSync('node', [SHIP, ...args, '--config', 'ship.json'], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, CI: '', GITHUB_ACTOR: '', ...env },
  })
  const json = args.includes('--json') && r.stdout.trim() ? JSON.parse(r.stdout) : undefined
  return { code: r.status, out: r.stdout + r.stderr, json }
}

test('a target with no changed file since its last deploy needs no deploy', () => {
  const dir = repo('docs/notes.md')
  const json = ship(dir, ['app', '--check', '--ci', '--json'])
  assert.equal(json.code, 0)
  assert.equal(json.json.noChange, true)
  assert.deepEqual(json.json.changed, [])
  assert.equal(json.json.verdict, 'no change')
  assert.deepEqual(json.json.stages, {})
  const text = ship(dir, ['app', '--check', '--ci'])
  assert.match(text.out, /^No change for app since [0-9a-f]{7}\.$/m)
  assert.ok(!text.out.includes('deploy checklist'))
})

test('the deploy checklist stops a deploy while a blocking item is not done', () => {
  const dir = repo('app/main.js')
  const { code, json } = ship(dir, ['app', '--check', '--ci', '--json'])
  assert.equal(code, 1)
  assert.equal(json.verdict, 'not ready')
  assert.equal(json.noChange, false)
  assert.deepEqual(json.changed, ['app/main.js'])
  assert.deepEqual(
    json.stages.deploy.map(r => [r.id, r.state]),
    [
      ['ok', 'done'],
      ['gate', 'not done'],
    ],
  )
  assert.match(json.stages.deploy[1].title, /^The gate of [0-9a-f]{7} passed$/)
})

test('only the owner accepts a blocking item, and only with a reason', () => {
  const dir = repo('app/main.js')
  const accept = ['app', '--check', '--ci', '--json', '--accept', 'gate', '--reason', 'CI is down']
  const other = ship(dir, accept, { GITHUB_ACTOR: 'someone' })
  assert.equal(other.code, 3)
  assert.match(other.out, /only the owner \(the-owner\) can accept gate/)
  const owner = ship(dir, accept, { GITHUB_ACTOR: 'the-owner' })
  assert.equal(owner.code, 0)
  assert.equal(owner.json.verdict, 'ready')
  assert.deepEqual(owner.json.stages.deploy[1], {
    id: 'gate',
    title: owner.json.stages.deploy[1].title,
    state: 'accepted',
    detail: 'the-owner: CI is down',
  })
})

test('an ask item with no answer blocks in CI, and --answer answers it', () => {
  const dir = repo('app/main.js', {
    checklist: {
      deploy: [{ id: 'flag', title: 'The flag is off', ask: 'Is the flag off?' }],
      release: [],
    },
  })
  writeFileSync(join(dir, 'gate-ok'), '')
  const open = ship(dir, ['app', '--check', '--ci', '--json'])
  assert.equal(open.code, 1)
  assert.equal(open.json.stages.deploy[0].state, 'no answer')
  const answered = ship(dir, ['app', '--check', '--ci', '--json', '--answer', 'flag=done'])
  assert.equal(answered.code, 0)
  assert.equal(answered.json.verdict, 'ready')
})

test('a deploy runs the checklist, the steps and the release checklist', () => {
  const dir = repo('app/main.js')
  writeFileSync(join(dir, 'gate-ok'), '')
  writeFileSync(join(dir, 'up-ok'), '')
  const { code, json } = ship(dir, ['app', '--yes', '--rung', 'fix', '--json'])
  assert.equal(code, 0)
  assert.equal(json.verdict, 'done')
  assert.equal(json.rung, 'fix')
  assert.equal(json.target, 'app')
  assert.match(json.since, /^[0-9a-f]{40}$/)
  assert.deepEqual(
    json.stages.steps.map(r => [r.id, r.state]),
    [['push', 'done']],
  )
  assert.deepEqual(
    json.stages.release.map(r => [r.id, r.state]),
    [['up', 'done']],
  )
  assert.ok(existsSync(join(dir, 'pushed')))
})

test('a done release checklist records the deploy; an open one does not', () => {
  const dir = repo('app/main.js', { record: ['echo {target} {sha} > recorded'] })
  writeFileSync(join(dir, 'gate-ok'), '')
  const open = ship(dir, ['app', '--yes', '--json'])
  assert.equal(open.json.verdict, 'open')
  assert.equal(open.json.record, undefined)
  assert.ok(!existsSync(join(dir, 'recorded')))
  writeFileSync(join(dir, 'up-ok'), '')
  const { code, json } = ship(dir, ['app', '--release', '--json'])
  assert.equal(code, 0)
  assert.deepEqual(json.record, [{ run: `echo app ${json.sha} > recorded`, state: 'done' }])
  assert.equal(readFileSync(join(dir, 'recorded'), 'utf8'), `app ${json.sha}\n`)
})

test('a target with record [] records nothing, and a failed record does not undo the deploy', () => {
  const none = repo('app/main.js', { record: ['touch recorded'] })
  const cfg = JSON.parse(readFileSync(join(none, 'ship.json'), 'utf8'))
  cfg.deploy.targets.app.record = []
  writeFileSync(join(none, 'ship.json'), JSON.stringify(cfg))
  writeFileSync(join(none, 'up-ok'), '')
  assert.deepEqual(ship(none, ['app', '--release', '--json']).json.record, [])
  assert.ok(!existsSync(join(none, 'recorded')))

  const fails = repo('app/main.js', { record: ['exit 4'] })
  writeFileSync(join(fails, 'up-ok'), '')
  const { code, json, out } = ship(fails, ['app', '--release'])
  assert.equal(code, 0)
  assert.equal(json, undefined)
  assert.match(out, /the record of the deploy failed/)
})

test('--rung auto with no last deploy gives feature, so each item applies', () => {
  const dir = repo('app/main.js')
  const cfg = JSON.parse(readFileSync(join(dir, 'ship.json'), 'utf8'))
  delete cfg.deploy.targets.app.since
  writeFileSync(join(dir, 'ship.json'), JSON.stringify(cfg))
  const { json } = ship(dir, ['app', '--check', '--ci', '--json', '--rung', 'auto'])
  assert.equal(json.rung, 'feature')
  assert.equal(json.since, null)
  assert.equal(json.changed, null)
  assert.equal(json.noChange, false)
})

test('a failed step stops the deploy with exit code 2', () => {
  const dir = repo('app/main.js')
  writeFileSync(join(dir, 'gate-ok'), '')
  writeFileSync(join(dir, 'step-fails'), '')
  const { code, json } = ship(dir, ['app', '--yes', '--json'])
  assert.equal(code, 2)
  assert.equal(json.verdict, 'failed')
  assert.equal(json.stages.release, undefined)
})

test('an open release checklist gives exit code 1, and --release runs it again', () => {
  const dir = repo('app/main.js')
  writeFileSync(join(dir, 'gate-ok'), '')
  const first = ship(dir, ['app', '--yes', '--json'])
  assert.equal(first.code, 1)
  assert.equal(first.json.verdict, 'open')
  writeFileSync(join(dir, 'up-ok'), '')
  const again = ship(dir, ['app', '--release', '--json'])
  assert.equal(again.code, 0)
  assert.equal(again.json.verdict, 'done')
  assert.equal(again.json.stages.deploy, undefined)
})

test('a command of an item gets the commit of the last deploy as {since}', () => {
  const dir = repo('app/main.js', {
    checklist: {
      deploy: [
        {
          id: 'since',
          title: 'The last deploy is known',
          run: 'test "{since}" = "$(git rev-parse HEAD~1)"',
          when: { run: 'git diff --quiet {since} HEAD -- README.md' },
        },
      ],
      release: [],
    },
  })
  writeFileSync(join(dir, 'gate-ok'), '')
  const { code, json } = ship(dir, ['app', '--check', '--json'])
  assert.equal(code, 0)
  assert.deepEqual(json.stages.deploy[0], {
    id: 'since',
    title: 'The last deploy is known',
    state: 'done',
    detail: '',
  })
})

test('a deploy with no --yes and no terminal does not run a step', () => {
  const dir = repo('app/main.js')
  writeFileSync(join(dir, 'gate-ok'), '')
  const { code, out } = ship(dir, ['app'])
  assert.equal(code, 1)
  assert.match(out, /give --yes/)
  assert.ok(!existsSync(join(dir, 'pushed')))
})

test('a usage error gives exit code 3', () => {
  const dir = repo('app/main.js')
  assert.equal(ship(dir, ['moon']).code, 3)
  assert.equal(ship(dir, ['app', '--rung', 'huge']).code, 3)
})
