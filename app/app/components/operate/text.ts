// The words of Operate (Kiln Tracker FR-3, WI-6), as the Operate design board has them. Pure
// functions of the answer of GET /operate.
import { ago } from '@kiln/pr'
import {
  FlagSourceKind,
  FlagSourceLevel,
  FlagStatus,
  ROLLOUT_STEPS,
  nextStep,
  type OperateAnswer,
  type OperateAuditEntry,
  type OperateFiled,
  type OperateFlag,
  type OperateSource,
} from '@kiln/flags/operate'

/** A share from 0 to 1 as a percent, such as "12.5%". */
export const percent = (share: number) => `${Number((share * 100).toFixed(1))}%`

const kindOf = (value: string) => FlagSourceKind.valueFor(value)
const statusOf = (flag: OperateFlag) => FlagStatus.valueFor(flag.status) ?? FlagStatus.Off
const isBenchdog = (flag: OperateFlag) => flag.source === FlagSourceKind.Benchdog.value

/** The name of the source of a flag: "Benchdog", or "Waffle · read only". */
export function sourceWord(flag: OperateFlag): string {
  const kind = kindOf(flag.source)
  if (!kind) return flag.source
  return kind.level === FlagSourceLevel.ReadOnly ? `${kind.word} · read only` : kind.word
}

/** The name of the source of a flag: "Benchdog" or "Waffle". */
export function sourceName(flag: OperateFlag): string {
  return kindOf(flag.source)?.word ?? flag.source
}

/** The note of a read-only flag, in the inspector. */
export function readOnlyNote(flag: OperateFlag): string {
  return kindOf(flag.source) === FlagSourceKind.Waffle
    ? 'Waffle keeps no history. Kiln polls it every 5 minutes. Change this flag in the Django admin.'
    : `Kiln reads this flag from ${sourceName(flag)} and cannot change it.`
}

/** What the link of a read-only flag opens: "Django admin" for Waffle. */
export function providerLabel(flag: OperateFlag): string {
  return kindOf(flag.source) === FlagSourceKind.Waffle ? 'Django admin' : sourceName(flag)
}

const groupsText = (groups: readonly string[]) =>
  groups.length === 1 ? `The group ${groups[0]}` : `The groups ${groups.join(' and ')}`

/** The column "Who gets it". */
export function whoGetsIt(flag: OperateFlag): string {
  const status = statusOf(flag)
  if (status === FlagStatus.Halted) return '0%: rolled back'
  if (flag.exposure === 0) return flag.groups.length > 0 ? groupsText(flag.groups) : 'Nobody'
  if (!isBenchdog(flag)) {
    const of = flag.key.startsWith('sample:') ? 'requests' : 'users'
    return flag.exposure === 1 ? `Each of the ${of}` : `${percent(flag.exposure)} of ${of}`
  }
  if (flag.exposure < 1) return `${percent(flag.exposure)} of actors`
  return status === FlagStatus.Live ? '100% of actors' : 'Each actor'
}

/** The word of the state badge. A read-only flag that some users get says its share. */
export function stateWord(flag: OperateFlag): string {
  const status = statusOf(flag)
  if (status !== FlagStatus.Partial) return status.word
  return flag.key.startsWith('sample:')
    ? `Sample ${percent(flag.exposure)}`
    : `On for ${percent(flag.exposure)}`
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 'S'}`

/** The line over the title: the flags of each source, such as "BENCHDOG · 5 FLAGS · 1 ROLLOUT". */
export function eyebrow(answer: OperateAnswer): string {
  const parts: string[] = []
  for (const source of answer.sources) {
    const kind = kindOf(source.kind)
    const flags = answer.flags.filter(flag => flag.source === source.kind)
    if (!kind || flags.length === 0) continue
    const name = kind.word.toUpperCase()
    if (kind === FlagSourceKind.Benchdog) {
      const rolling = flags.filter(flag => statusOf(flag) === FlagStatus.RollingOut).length
      parts.push(name, plural(flags.length, 'FLAG'), plural(rolling, 'ROLLOUT'))
    } else parts.push(name, `${plural(flags.length, 'FLAG')}, READ ONLY`)
  }
  parts.push(`YOU SEE ${answer.environment.toUpperCase()}`)
  return parts.join(' · ')
}

/** The state of an issue that the tracker keeps: the part of an Issue that this file reads. */
export interface FlagIssue {
  key: string | null
  title: string
  flag?: string | null
  state: string
  estimate: { median?: number | null }
}

/**
 * The issue of a flag, as "HAR-62 The Playwright driver", or an empty text. Many issues can have
 * one flag. The open issue with the largest median is the one of the flag, and the newest wins a
 * tie. With no open issue, the newest issue of the flag.
 */
// shortcut: the issue of a flag is a rule of display. Give a field "main issue" to the flag when
// a team needs another choice.
export function issueOfFlag(
  issues: readonly FlagIssue[],
  finished: ReadonlySet<string>,
  key: string,
): string {
  const number = (issue: FlagIssue) => Number(/-(\d+)$/.exec(issue.key ?? '')?.[1] ?? 0)
  const of = issues.filter(issue => issue.flag === key)
  const open = of.filter(issue => !finished.has(issue.state))
  const pool = open.length > 0 ? open : of
  const [issue] = [...pool].sort(
    (a, b) =>
      (open.length > 0 ? (b.estimate.median ?? 0) - (a.estimate.median ?? 0) : 0) ||
      number(b) - number(a),
  )
  return issue ? `${issue.key ?? ''} ${issue.title}`.trim() : ''
}

/** The text of an entry of the audit log, such as "driver.playwright 5% → 25%". */
export function auditText(entry: OperateAuditEntry): string {
  const flag = entry.flag ?? 'The flags'
  const { before, after } = entry
  if (after === null) return `${flag}: removed`
  if (before !== null && before !== after) return `${flag} ${percent(before)} → ${percent(after)}`
  if (after === 0)
    return entry.action === 'flag.create'
      ? `${flag}: off, for named groups or actors`
      : `${flag}: off`
  return `${flag}: ${percent(after)}`
}

export type StepState = 'done' | 'now' | 'next' | 'halted' | 'skipped'

export interface Rollout {
  flag: OperateFlag
  chain: { label: string; state: StepState }[]
  halted: boolean
  /** The next step in percent, or null at 100% and after a halt. */
  next: number | null
  /** The summary of the chain for a screen reader. */
  label: string
}

const STEP_LABELS = ROLLOUT_STEPS.map(step => `${step}%`)
const ALL_STEPS = `${STEP_LABELS.slice(0, -1).join(', ')}, then ${STEP_LABELS.at(-1)}`

/** The index of the last step at or under a share, or -1 under the first step. */
const stepIndex = (share: number) => ROLLOUT_STEPS.findLastIndex(step => step <= share * 100)

/**
 * The Benchdog rollout that runs now, or that halted: its steps of 5%, 25%, 50% and 100%. A halt
 * shows at the step of the kill in the audit log.
 */
export function rolloutOf(answer: OperateAnswer): Rollout | null {
  const flag = answer.flags.find(
    f =>
      isBenchdog(f) && (statusOf(f) === FlagStatus.RollingOut || statusOf(f) === FlagStatus.Halted),
  )
  if (!flag) return null
  const halted = statusOf(flag) === FlagStatus.Halted
  const kill = answer.audit.find(entry => entry.flag === flag.key && entry.action === 'flag.kill')
  const at = Math.max(0, stepIndex(halted ? (kill?.before ?? 0) : flag.exposure))
  const chain = STEP_LABELS.map((label, index): Rollout['chain'][number] => {
    if (index < at) return { label, state: 'done' }
    if (index === at)
      return halted ? { label: `Halted at ${label}`, state: 'halted' } : { label, state: 'now' }
    return { label, state: halted ? 'skipped' : 'next' }
  })
  return {
    flag,
    chain,
    halted,
    next: halted ? null : nextStep(Math.round(flag.exposure * 100)),
    label: halted
      ? `The rollout halted at ${STEP_LABELS[at]}.`
      : `The rollout is at ${STEP_LABELS[at]} of ${ALL_STEPS}.`,
  }
}

/** The level badge of a source: "Control", "Read only" or "No flag". */
export function levelWord(source: OperateSource): string {
  const kind = kindOf(source.kind)
  if (!kind) return ''
  return kind.level === FlagSourceLevel.Deployments ? 'No flag' : kind.level.word
}

/** The line of a source in the panel Flag sources. */
export function sourceDetail(source: OperateSource, now: number): string {
  if (!source.connected) return source.error ?? 'The source did not answer.'
  const kind = kindOf(source.kind)
  if (kind === FlagSourceKind.Benchdog) return 'Step, halt and start again. Reports halts.'
  if (kind === FlagSourceKind.Deployments)
    return 'Used for features with no flag. Live is the first good production deployment after the merge.'
  const poll = source.polledAt
    ? `polled every 5 minutes, last poll ${ago(source.polledAt, now)}`
    : 'polled every 5 minutes, no poll yet'
  if (kind === FlagSourceKind.Waffle)
    return `${source.via === 'database' ? 'By a read-only database role' : 'By the Kiln JSON view'}, ${poll}`
  return `Read only, ${poll}`
}

/** The line under the title of a filed issue, as the Operate board says it (FR-19). */
export function filedMeta(item: OperateFiled, when: string): string {
  const team = `Team ${item.team}`
  if (item.kind === 'stale-flag')
    return `${team} · ${item.likelyDays ?? 1} day${(item.likelyDays ?? 1) === 1 ? '' : 's'} · filed by the stale-flag report`
  // The words of the priorities of the issues page; Operate does not load @kiln/tracker-docs.
  const name =
    item.priority === 'none' ? '' : item.priority[0]!.toUpperCase() + item.priority.slice(1)
  return `${team} · ${name ? `priority ${name} · ` : ''}filed ${when}`
}

/** The tone of the state of a filed issue: a halt in Triage is red, work in progress is blue. */
export function filedTone(item: OperateFiled): 'fail' | 'info' | 'neutral' {
  if (item.category === 'triage') return 'fail'
  return item.category === 'started' || item.category === 'review' ? 'info' : 'neutral'
}
