// The words of the Coder insights screen (FR-23, board InsightsCoder of the design canvas).
import type { InsightRow } from '@kiln/stacks'
import { StatusState } from '@kiln/github'

/** The limits of the run: the arguments of the coder-insights skill. */
export const RUN_ARGS = ['days=60', 'prs=3', 'branches=2', 'open=3']
/** The most insight pull requests that stay open at one time (the argument open=3). */
export const OPEN_LIMIT = 3

const KINDS: Record<string, { label: string; why: string }> = {
  check: { label: 'Check', why: 'Why a check:' },
  'review-guide': { label: 'Guide', why: 'Why a review guide line:' },
  rule: { label: 'Rule', why: 'Why a rule:' },
  skill: { label: 'Skill', why: 'Why a skill:' },
}

export const kindOf = (row: InsightRow): string => KINDS[row.kind]?.label ?? row.kind
export const whyOf = (row: InsightRow): string => KINDS[row.kind]?.why ?? 'Why:'
export const stateOf = (row: InsightRow): string =>
  row.state.charAt(0).toUpperCase() + row.state.slice(1)

/** Each evidence chip: "#131 round 2" from the findings, else "#131". */
export function evidenceOf(row: InsightRow): string[] {
  if (row.findings.length === 0) return row.evidence.map(number => `#${number}`)
  return row.findings.map(finding => `#${finding.pr} round ${finding.round}`)
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** For example "4 pull requests · 4 branches · 4 fixed · 2026-11-18 to 2026-12-04". */
export function factsOf(row: InsightRow): string {
  const prs = new Set([...row.evidence, ...row.findings.map(finding => finding.pr)]).size
  const parts = [plural(prs, 'pull request', 'pull requests')]
  if (row.findings.length > 0) {
    parts.push(
      plural(new Set(row.findings.map(finding => finding.branch)).size, 'branch', 'branches'),
    )
    for (const state of ['fixed', 'accepted']) {
      const count = row.findings.filter(finding => finding.state === state).length
      if (count > 0) parts.push(`${count} ${state}`)
    }
    const dates = row.findings.map(finding => finding.date).sort()
    parts.push(`${dates[0]} to ${dates[dates.length - 1]}`)
  }
  return parts.join(' · ')
}

const side = (counts: number[] | undefined) => {
  const [count = 0, of = 0] = counts ?? []
  return { count, of }
}

/** The bar labels and the bar heights (0 to 1) of the recurrence panel. */
export function barsOf(row: InsightRow) {
  const before = side(row.counts?.before)
  const after = side(row.counts?.after)
  return {
    before: before.of === 0 ? 'None yet' : `${before.count} of ${before.of}`,
    after: after.of === 0 ? 'None yet' : `${after.count} of ${after.of}`,
    beforeHeight: before.of === 0 ? 0 : before.count / before.of,
    afterHeight: after.of === 0 ? 0 : after.count / after.of,
    afterEmpty: after.of === 0,
  }
}

/** The change of the recurrence after the merge, in percent, or null before 10 after. */
export function changeOf(row: InsightRow): number | null {
  const before = side(row.counts?.before)
  const after = side(row.counts?.after)
  if (row.state === 'dismissed' || after.of < 10 || before.count === 0 || before.of === 0)
    return null
  const rate = before.count / before.of
  return Math.round(((after.count / after.of - rate) / rate) * 100)
}

/** For example "−67%" or "+20%". */
export const percent = (change: number): string => (change < 0 ? `−${-change}%` : `+${change}%`)

export const changeText = (row: InsightRow): string => {
  const change = changeOf(row)
  return change === null ? 'Not measured' : percent(change)
}

/** The line under the change of the recurrence panel. */
export function recurrenceNote(row: InsightRow): string {
  const after = side(row.counts?.after)
  if (row.state === 'dismissed') return 'Dismissed groups are not measured.'
  if (changeOf(row) !== null)
    return `Over ${after.of} pull requests after${row.prNumber === null ? ' the merge' : ` #${row.prNumber}`}.`
  if (row.state === 'open' && row.prNumber !== null)
    return `Counts start when #${row.prNumber} merges.`
  if (after.of > 0) return `${after.count} of ${after.of} so far.`
  return 'Counts start after the merge.'
}

const checksText = (checks: StatusState | null): string => {
  if (checks === null) return 'no checks'
  if (checks === StatusState.Success) return 'checks pass'
  if (checks === StatusState.Failure || checks === StatusState.Error) return 'checks fail'
  return 'checks run'
}

/** The line under a live insight pull request, for example "Open · checks pass · live from GitHub". */
export function prNoteOf(row: InsightRow): string {
  if (!row.live || row.state !== 'open') return ''
  return `Open · ${checksText(row.checks)} · live from GitHub`
}

/** The words in the place of the insight pull request of a group that has none. */
export function noPrText(row: InsightRow, rows: readonly InsightRow[]): string {
  if (row.state === 'dismissed') return 'No pull request. The group is dismissed.'
  const last = rows.find(other => other.state === 'open' && other.prNumber !== null)
  return last
    ? `No pull request yet. Each run opens one pull request, and the last run opened #${last.prNumber}. The next run opens this one.`
    : 'No pull request yet. The next run opens one.'
}

/** The chip next to the insight pull request: "Draft", "Merged", or an empty text. */
export function prChipOf(row: InsightRow): string {
  if (row.state === 'open') return row.draft ? 'Draft' : ''
  return row.state === 'merged' || row.state === 'measured' ? 'Merged' : ''
}

/** One tile of the screen. */
export interface InsightTile {
  name: string
  value: string
  accent: string
  /** The colour of the accent: ok (green) for a fall of the recurrence, plain (muted) for a count. */
  tone?: 'ok' | 'plain'
  note: string
}

function openTile(rows: readonly InsightRow[]): InsightTile {
  const open = rows.filter(row => row.state === 'open' && row.pr !== null)
  const draft = open.find(row => row.draft)
  return {
    name: 'Open insight pull requests',
    value: `${open.length}`,
    accent: `of ${OPEN_LIMIT} allowed`,
    tone: 'plain',
    note: `${draft ? `#${draft.prNumber} is a draft. ` : ''}The argument open=${OPEN_LIMIT} sets the limit.`,
  }
}

const groupsTile = (rows: readonly InsightRow[]): InsightTile => ({
  name: 'Groups that pass',
  value: `${rows.filter(row => row.state !== 'dismissed').length}`,
  accent: '',
  note: '3 pull requests or more, from 2 branches or more, in 60 days. The dismissed group does not count.',
})

/** The words of the first measured fix: its change, and its counts before and after the merge. */
function measuredWords(row: InsightRow, change: number): Omit<InsightTile, 'name' | 'value'> {
  const bars = barsOf(row)
  return {
    accent: `${change < 0 ? '↓' : '↑'} recurrence ${percent(change)}`,
    tone: change < 0 ? 'ok' : undefined,
    note: `${row.title}: ${bars.before} before${row.prNumber === null ? '' : ` #${row.prNumber}`}, ${bars.after} after.`,
  }
}

function measuredTile(rows: readonly InsightRow[]): InsightTile {
  const measured = rows.flatMap(row => {
    const change = changeOf(row)
    return change === null ? [] : [{ row, change }]
  })
  const [first] = measured
  const words = first
    ? measuredWords(first.row, first.change)
    : {
        accent: '',
        tone: undefined,
        note: 'No fix has 10 polished pull requests after its merge yet.',
      }
  return { name: 'Measured fixes', value: `${measured.length}`, ...words }
}

/** The three tiles of the board: the open insight pull requests, the groups, the measured fixes. */
export const tilesOf = (rows: readonly InsightRow[]): InsightTile[] => [
  openTile(rows),
  groupsTile(rows),
  measuredTile(rows),
]

/** The command that "Run Coder insights" copies. */
export const runCommand = (): string => `/coder-insights ${RUN_ARGS.join(' ')}`
