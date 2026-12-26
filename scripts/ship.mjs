#!/usr/bin/env node
// `pnpm ship <target>`: the rollout of one deploy target, from the `deploy` key of
// .skillsaw/config.json (AGENTS.md, "The change ladder and ship"). The name is not `deploy`,
// because `pnpm deploy` is a command of pnpm.
//
//   pnpm ship                     list the targets and the files changed since each last deploy
//   pnpm ship site                the deploy checklist, the deploy steps, the release checklist
//   pnpm ship site --check        the deploy checklist only (pages.yml runs it with --ci)
//   pnpm ship site --dry-run      the deploy checklist, then print the deploy steps
//   pnpm ship site --release      the release checklist only, for example 1 hour after the deploy
//
//   --rung patch|fix|win|feature  the rung of the change (default feature: each item applies)
//   --rung auto                   the highest rung label of the pull requests since the last deploy
//   --answer <id>=done|no|na      the answer of an `ask` item, with no prompt
//   --accept <id> --reason <text> the owner accepts a blocking item that is not done
//   --ci                          skip `local` items; an `ask` item with no answer is not done
//   --yes                         deploy with no prompt
//   --json                        print the report as JSON
//   --config <file>               default .skillsaw/config.json
//
// When no file of the target changed since its last deploy, ship says so and stops with 0.
// When the release checklist is done, ship runs the `record` commands of the target (or of
// `deploy`): for the server and the worker, a GitHub deployment with the state success.
// Exit codes: 0 done, 1 a blocking item is not done, 2 a deploy step failed, 3 a usage error.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

export const RUNGS = ['patch', 'fix', 'win', 'feature']

/** The prefix of a rung label, from `ladder.label` (`rung:{rung}` gives `rung:`). */
export const labelPrefix = config => (config.ladder?.label ?? 'rung:{rung}').split('{rung}')[0]

/**
 * The rung of a deploy: the highest rung label of its pull requests. A pull request with no rung
 * label, a commit with no pull request, or no commit at all gives feature, so each item applies.
 */
export function rungOf(labelSets, prefix = 'rung:') {
  if (labelSets.length === 0) return 'feature'
  const rank = labels => {
    const rungs = labels
      .filter(label => label.startsWith(prefix))
      .map(label => RUNGS.indexOf(label.slice(prefix.length)))
    return rungs.length && rungs.every(r => r >= 0) ? Math.max(...rungs) : RUNGS.length - 1
  }
  return RUNGS[Math.max(...labelSets.map(rank))]
}

/** The record commands of a target. The `record` of a target replaces the shared one. */
export const recordOf = (config, name) =>
  config.deploy?.targets?.[name]?.record ?? config.deploy?.record ?? []

/** A glob with `**`, `*` and `?` as a RegExp. `dir/**` also matches `dir`. */
export function globToRegExp(glob) {
  let out = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') {
        out += '(?:.*/)?'
        i += 2
      } else if (i + 2 === glob.length && out.endsWith('/')) {
        out = `${out.slice(0, -1)}(?:/.*)?`
        i += 1
      } else {
        out += '.*'
        i += 1
      }
    } else if (c === '*') out += '[^/]*'
    else if (c === '?') out += '[^/]'
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${out}$`)
}

export const matchesAny = (file, globs) => globs.some(glob => globToRegExp(glob).test(file))

/** Puts each `{name}` of `vars` into `text`. An unknown name stays as it is. */
export const expand = (text, vars) =>
  text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all))

/**
 * Why an item does not apply, or undefined when it applies. `changed` is null when the files
 * since the last deploy are not known: then an item with `when.paths` applies. `ran` is the
 * result of the command `when.run`. With `when.paths` and `when.run`, either one is enough.
 */
export function skipReason(item, { rung, changed, ci }, ran) {
  if (ci && item.local) return 'local only'
  const when = item.when ?? {}
  if (when.rung && RUNGS.indexOf(rung) < RUNGS.indexOf(when.rung)) return `rung ${when.rung} and up`
  const triggers = []
  if (when.paths) triggers.push(changed ? changed.some(file => matchesAny(file, when.paths)) : true)
  if (when.run) triggers.push(ran === true)
  if (triggers.length && !triggers.some(Boolean)) return 'no change triggers it'
  return undefined
}

/** The deploy checklist, the steps and the release checklist of one target. */
export function planFor(config, name) {
  const deploy = config.deploy ?? {}
  const target = deploy.targets?.[name]
  if (!target) {
    const names = Object.keys(deploy.targets ?? {}).join(', ') || 'none'
    throw new UsageError(`ship: no target ${name}; the targets are ${names}`)
  }
  return {
    target,
    deployChecklist: [...(deploy.checklist?.deploy ?? []), ...(target.checklist?.deploy ?? [])],
    steps: target.steps ?? [],
    releaseChecklist: [...(deploy.checklist?.release ?? []), ...(target.checklist?.release ?? [])],
  }
}

/** The blocking items that are not done. An item blocks unless it says `blocking: false`. */
export const blockers = results =>
  results.filter(r => r.item.blocking !== false && !['done', 'n/a', 'accepted'].includes(r.state))

export class UsageError extends Error {}

export function parseArgs(argv) {
  const opts = { answers: {}, accept: {}, rung: 'feature', stage: 'all' }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const next = () => {
      if (argv[i + 1] === undefined) throw new UsageError(`ship: ${arg} needs a value`)
      return argv[++i]
    }
    if (arg === '--check') opts.stage = 'check'
    else if (arg === '--release') opts.stage = 'release'
    else if (arg === '--dry-run') opts.dryRun = true
    else if (arg === '--ci') opts.ci = true
    else if (arg === '--yes') opts.yes = true
    else if (arg === '--json') opts.json = true
    else if (arg === '--config') opts.config = next()
    else if (arg === '--rung') {
      opts.rung = next()
      if (opts.rung !== 'auto' && !RUNGS.includes(opts.rung))
        throw new UsageError(`ship: --rung auto|${RUNGS.join('|')}`)
    } else if (arg === '--answer') {
      const [id, value] = next().split('=')
      if (!['done', 'no', 'na'].includes(value))
        throw new UsageError(`ship: --answer ${id}=done|no|na`)
      opts.answers[id] = value
    } else if (arg === '--accept') opts.accept[next()] = ''
    else if (arg === '--reason') {
      const ids = Object.keys(opts.accept)
      if (ids.length === 0) throw new UsageError('ship: --reason comes after --accept <id>')
      opts.accept[ids.at(-1)] = next()
    } else if (arg.startsWith('--')) throw new UsageError(`ship: no option ${arg}`)
    else if (opts.target) throw new UsageError('ship: give one target')
    else opts.target = arg
  }
  for (const [id, reason] of Object.entries(opts.accept))
    if (!reason.trim()) throw new UsageError(`ship: --accept ${id} needs --reason <text>`)
  return opts
}

const sh = command => {
  const r = spawnSync(command, { shell: true, encoding: 'utf8' })
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() }
}
const line = command => {
  const result = sh(command)
  return result.ok ? result.out.split('\n')[0].trim() : ''
}
const tail = text => text.split('\n').slice(-3).join(' | ')
const inCi = opts => Boolean(opts.ci) || !['', '0', 'false'].includes(process.env.CI ?? '')

function variables(config) {
  const deploy = config.deploy ?? {}
  const version = deploy.version
    ? JSON.parse(readFileSync(deploy.version, 'utf8')).version
    : undefined
  const remote = line('git remote get-url origin').match(/github\.com[:/](.+?)(?:\.git)?$/)?.[1]
  const sha = line('git rev-parse HEAD')
  return {
    sha,
    short: sha.slice(0, 7),
    branch: line('git branch --show-current'),
    repo: deploy.repo ?? remote ?? '',
    version,
    tag: version && `v${version}`,
    ...deploy.vars,
  }
}

/** The files changed since the last deploy of the target, or null when `since` gives no ref. */
function changedSince(target, vars) {
  if (!target.since) return { ref: null, changed: null }
  const ref = line(expand(target.since, vars))
  if (!/^[\w./-]+$/.test(ref) || ref === 'null') return { ref: null, changed: null }
  if (!sh(`git cat-file -e ${ref}^{commit}`).ok) sh(`git fetch -q origin ${ref}`)
  const diff = sh(`git diff --name-only ${ref} HEAD`)
  return { ref, changed: diff.ok ? diff.out.split('\n').filter(Boolean) : null }
}

/**
 * The labels of each pull request of the commits since `ref`, for `--rung auto`. A commit with
 * no pull request gives no labels. More than 100 commits give no labels, so the rung is feature.
 * https://docs.github.com/en/rest/commits/commits#list-pull-requests-associated-with-a-commit
 */
function labelSetsSince(ref, vars) {
  const commits = sh(`git rev-list --max-count=101 ${ref}..HEAD`).out.split('\n').filter(Boolean)
  if (commits.length > 100) return [[]]
  const byPull = new Map()
  const sets = []
  for (const commit of commits) {
    const r = sh(
      `gh api repos/${vars.repo}/commits/${commit}/pulls --jq '[.[] | {n: .number, l: [.labels[].name]}]'`,
    )
    const pulls = r.ok ? JSON.parse(r.out || '[]') : []
    if (pulls.length === 0) sets.push([])
    for (const { n, l } of pulls) byPull.set(n, l)
  }
  return [...sets, ...byPull.values()]
}

/**
 * The login of the person who runs ship: `$GITHUB_ACTOR` in CI, else the login of gh.
 * https://docs.github.com/en/rest/users/users#get-the-authenticated-user
 */
const userOf = opts =>
  inCi(opts) ? (process.env.GITHUB_ACTOR ?? '') : line('gh api user --jq .login')

async function ask(question, opts) {
  if (opts.ci || !process.stdin.isTTY) return undefined
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = (await rl.question(`   ? ${question} [done/no/na] `)).trim()
  rl.close()
  return ['done', 'no', 'na'].includes(answer) ? answer : undefined
}

async function checkItem(item, ctx) {
  const ran = item.when?.run ? sh(expand(item.when.run, ctx.vars)).ok : undefined
  const why = skipReason(item, ctx, ran)
  if (why) return { item, state: 'n/a', detail: why }
  if (item.ask) {
    const answer = ctx.opts.answers[item.id] ?? (await ask(expand(item.ask, ctx.vars), ctx.opts))
    const state = { done: 'done', no: 'not done', na: 'n/a' }[answer] ?? 'no answer'
    return { item, state, detail: answer ? 'a person answered' : `--answer ${item.id}=done|no|na` }
  }
  const { times = 1, every = 10 } = item.retry ?? {}
  let result
  for (let attempt = 1; attempt <= times; attempt++) {
    result = sh(expand(item.run, ctx.vars))
    if (result.ok || attempt === times) break
    await sleep(every * 1000)
  }
  return { item, state: result.ok ? 'done' : 'not done', detail: result.ok ? '' : tail(result.out) }
}

async function runChecklist(label, items, ctx) {
  const results = []
  for (const item of items) {
    let result = await checkItem(item, ctx)
    const reason = ctx.opts.accept[item.id]
    if (reason !== undefined && blockers([result]).length) {
      ctx.user ??= userOf(ctx.opts)
      if (!ctx.owner || ctx.user !== ctx.owner)
        throw new UsageError(`ship: only the owner (${ctx.owner}) can accept ${item.id}`)
      result = { ...result, state: 'accepted', detail: `${ctx.user}: ${reason}` }
    }
    results.push(result)
  }
  if (!ctx.opts.json) {
    console.log(`\n== ${label}`)
    for (const { item, state, detail } of results) {
      const flag = item.blocking === false ? ' ' : '*'
      console.log(`${state.padEnd(9)}${flag} ${item.id.padEnd(22)} ${expand(item.title, ctx.vars)}`)
      if (detail && state !== 'done') console.log(`${' '.repeat(34)}${detail}`)
    }
  }
  return results
}

const reportOf = (results, vars) =>
  results.map(({ item, state, detail }) => ({
    id: item.id,
    title: expand(item.title, vars),
    state,
    detail,
  }))

async function confirm(target, steps, ctx) {
  if (ctx.opts.yes) return true
  if (!process.stdin.isTTY) {
    console.error('ship: give --yes to deploy with no prompt')
    return false
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(`\nRun ${steps.length} deploy steps of ${target}? [y/N] `)
  rl.close()
  return answer.trim().toLowerCase() === 'y'
}

function list(config, vars) {
  for (const [name, target] of Object.entries(config.deploy?.targets ?? {})) {
    const all = { ...vars, ...target.vars, target: name }
    const { ref, changed } = changedSince(target, all)
    const hits = changed?.filter(file => matchesAny(file, target.paths ?? ['**'])) ?? null
    const since = ref ? `since ${ref.slice(0, 12)}` : 'last deploy unknown'
    const what = hits === null ? '' : hits.length ? `${hits.length} changed files` : 'no change'
    console.log(
      `${name.padEnd(10)} ${expand(target.title, all)}\n${' '.repeat(11)}${since}${what && `; ${what}`}`,
    )
  }
}

export async function main(argv) {
  const opts = parseArgs(argv)
  const config = JSON.parse(readFileSync(opts.config ?? '.skillsaw/config.json', 'utf8'))
  const vars = variables(config)
  if (!opts.target) {
    list(config, vars)
    return 0
  }
  const plan = planFor(config, opts.target)
  Object.assign(vars, plan.target.vars, { target: opts.target })
  const { ref, changed: all } = changedSince(plan.target, vars)
  vars.since = ref ?? ''
  const changed = all?.filter(file => matchesAny(file, plan.target.paths ?? ['**'])) ?? null
  const rung =
    opts.rung !== 'auto'
      ? opts.rung
      : ref
        ? rungOf(labelSetsSince(ref, vars), labelPrefix(config))
        : 'feature'
  const ctx = { opts, vars, rung, ci: opts.ci, changed, owner: config.deploy?.owner }
  const report = {
    target: opts.target,
    sha: vars.sha,
    rung,
    since: ref,
    changed,
    noChange: changed !== null && changed.length === 0,
    stages: {},
    verdict: undefined,
  }
  const finish = (code, verdict) => {
    report.verdict = verdict
    if (opts.json) console.log(JSON.stringify(report, null, 2))
    return code
  }
  if (report.noChange && opts.stage !== 'release') {
    if (!opts.json) console.log(`No change for ${opts.target} since ${ref.slice(0, 7)}.`)
    return finish(0, 'no change')
  }
  if (!opts.json)
    console.log(`ship ${opts.target} at ${vars.short}, rung ${rung}, since ${ref ?? 'unknown'}`)

  if (opts.stage !== 'release') {
    const results = await runChecklist('deploy checklist', plan.deployChecklist, ctx)
    report.stages.deploy = reportOf(results, vars)
    if (blockers(results).length) {
      if (!opts.json) console.log('\nship: a blocking item (*) is not done. Nothing deployed.')
      return finish(1, 'not ready')
    }
    if (opts.stage === 'check') return finish(0, 'ready')
    const ranOf = step => (step.when?.run ? sh(expand(step.when.run, vars)).ok : undefined)
    const steps = plan.steps.filter(step => !skipReason(step, ctx, ranOf(step)))
    if (opts.dryRun) {
      if (!opts.json) console.log('\n== deploy steps (dry run)')
      report.stages.steps = steps.map(step => ({
        id: step.id,
        title: expand(step.title, vars),
        state: 'planned',
        detail: expand(step.run ?? `ask: ${step.ask}`, vars),
      }))
      if (!opts.json) for (const step of report.stages.steps) console.log(`  ${step.detail}`)
      return finish(0, 'ready')
    }
    if (!(await confirm(opts.target, steps, ctx))) return finish(1, 'stopped')
    const done = await runChecklist('deploy', steps, ctx)
    report.stages.steps = reportOf(done, vars)
    if (blockers(done).length) {
      if (!opts.json) console.log('\nship: a deploy step failed. Fix it, then run ship again.')
      return finish(2, 'failed')
    }
  }
  const released = await runChecklist('release checklist', plan.releaseChecklist, ctx)
  report.stages.release = reportOf(released, vars)
  if (blockers(released).length) {
    if (!opts.json)
      console.log(`\nship: the release checklist is not done. Do not turn on a flag. Run it again:
  pnpm ship ${opts.target} --release --rung ${rung}`)
    return finish(1, 'open')
  }
  // The record: https://docs.github.com/en/rest/deployments/deployments#create-a-deployment and
  // https://docs.github.com/en/rest/deployments/statuses#create-a-deployment-status
  report.record = recordOf(config, opts.target).map(command => {
    const run = expand(command, vars)
    return { run, state: sh(run).ok ? 'done' : 'not done' }
  })
  if (!opts.json) {
    for (const { run, state } of report.record) console.log(`${state.padEnd(10)} record: ${run}`)
    if (report.record.some(r => r.state !== 'done'))
      console.log(
        '\nship: the record of the deploy failed. The next `since` is older, so more applies.',
      )
    console.log('\nship: the release checklist is done. The flag step can start.')
  }
  return finish(0, 'done')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).then(
    code => process.exit(code),
    error => {
      console.error(error instanceof UsageError ? error.message : error)
      process.exit(3)
    },
  )
