// The Coder insights of a repo (FR-23 and FR-25 of the ladders and insights PRD): the groups of
// links.json, with the open insight pull requests of the list on top (DEC-13).
import type { Read, StatusState } from '@kiln/github'
import type {
  InsightDismissal,
  InsightFinding,
  InsightRecurrence,
  InsightReplay,
  LinkedInsight,
  LinksFile,
} from './links.ts'
import type { PullRequest } from './model.ts'

/** One Coder insights group of a repo, with its live state. */
export interface InsightRow {
  id: string
  title: string
  /** check, review-guide, rule or skill. Empty for an open pull request with no record yet. */
  kind: string
  /** listed, open, merged, measured or dismissed. */
  state: string
  /** The URL of the insight pull request (https), or null. */
  pr: string | null
  prNumber: number | null
  /** The numbers of the evidence pull requests. */
  evidence: number[]
  /** The recurrence text, or null with no recurrence. */
  recurrence: string | null
  /** The counts of the recurrence: [pull requests in the group, polished pull requests]. */
  counts: { before: number[]; after: number[] } | null
  /** True when the state comes from GitHub: the list, or the live read of the pull request. */
  live: boolean
  /** The insight pull request of the list is a draft. */
  draft: boolean
  /** The checks of the insight pull request of the list, or null. */
  checks: StatusState | null
  /** The title of the insight pull request of the list, or null. */
  prTitle: string | null
  why: string | null
  findings: InsightFinding[]
  replay: InsightReplay | null
  dismissed: InsightDismissal | null
}

const PREFIX = 'Coder insights:'
const HEAD = 'insights/'
/** The order of the pane of skillsaw: open, listed, merged, measured, dismissed. */
const ORDER = ['open', 'listed', 'merged', 'measured', 'dismissed']
/** The state of a group for each live state of its pull request (FR-8 of the PRD). */
const LIVE: Record<string, string> = { OPEN: 'open', MERGED: 'merged', CLOSED: 'dismissed' }
const rank = (state: string) => (ORDER.includes(state) ? ORDER.indexOf(state) : ORDER.length)

/** True for an insight pull request: the title prefix "Coder insights:" and the head insights/*. */
export const isInsightPr = (pr: PullRequest): boolean =>
  pr.title.startsWith(PREFIX) && pr.head.startsWith(HEAD)

const numberOf = (url: string | null): number | null => {
  const found = url ? /\/pull\/(\d+)$/.exec(url)?.[1] : undefined
  return found ? Number(found) : null
}

/** The change of a share in percent, for example " (−67%)". No text for a share of 0 before. */
function changeText(before: number, beforeOf: number, after: number, afterOf: number): string {
  if (before === 0 || beforeOf === 0) return ''
  const change = Math.round(((after / afterOf - before / beforeOf) / (before / beforeOf)) * 100)
  return ` (${change < 0 ? `−${-change}` : `+${change}`}%)`
}

/** For example "3 of the 10 polished pull requests before, 1 of the 10 after (−67%)". */
export function recurrenceText(
  recurrence: { readonly before: readonly number[]; readonly after: readonly number[] } | null,
): string | null {
  if (!recurrence) return null
  const [before = 0, beforeOf = 0] = recurrence.before
  const [after = 0, afterOf = 0] = recurrence.after
  const head = `${before} of the ${beforeOf} polished pull requests before`
  if (afterOf === 0) return `${head}, none after yet`
  if (afterOf < 10) return `${head}, ${after} of ${afterOf} so far`
  return `${head}, ${after} of the ${afterOf} after${changeText(before, beforeOf, after, afterOf)}`
}

const countsOf = (recurrence: Read<InsightRecurrence> | null) =>
  recurrence ? { before: [...recurrence.before], after: [...recurrence.after] } : null

/** The fields of a row that come from the insight pull request of the list. */
const listFields = (pr: PullRequest | undefined) => ({
  draft: pr?.isDraft ?? false,
  checks: pr?.checks ?? null,
  prTitle: pr?.title ?? null,
})

/** The state of a group: the live state of its pull request when Kiln read it and knows it. */
const stateOf = (group: Read<LinkedInsight>, read: string | undefined): string =>
  read ? (LIVE[read] ?? group.state) : group.state

/** The row of a group of links.json. `live` is its open pull request in the list. */
function groupRow(
  id: string,
  group: Read<LinkedInsight>,
  live: PullRequest | undefined,
  states: ReadonlyMap<number, string>,
): InsightRow {
  const number = numberOf(group.pr)
  const read = group.state === 'open' && number !== null ? states.get(number) : undefined
  return {
    id,
    title: group.title,
    kind: group.kind,
    state: live ? 'open' : stateOf(group, read),
    pr: live?.url ?? group.pr,
    prNumber: live?.number ?? number,
    evidence: [...group.evidence],
    recurrence: recurrenceText(group.recurrence),
    counts: countsOf(group.recurrence),
    live: live !== undefined || read !== undefined,
    ...listFields(live),
    why: group.why,
    findings: [...group.findings],
    replay: group.replay,
    dismissed: group.dismissed,
  }
}

/** The row of an open insight pull request with no group. */
const prRow = (id: string, pr: PullRequest): InsightRow => ({
  id,
  title: pr.title.slice(PREFIX.length).trim(),
  kind: '',
  state: 'open',
  pr: pr.url,
  prNumber: pr.number,
  evidence: [],
  recurrence: null,
  counts: null,
  live: true,
  ...listFields(pr),
  why: null,
  findings: [],
  replay: null,
  dismissed: null,
})

/**
 * The groups of one repo, with the live state (FR-23, DEC-13). An open insight pull request of the
 * list sets its group to open, by its head insights/<id>, and an open pull request with no group
 * gets a row of its own. `states` has the live state of the recorded open pull requests: a live
 * merged or closed state wins over the recorded Open. With no live state, the recorded Open stays.
 * shortcut: an open insight pull request with no record shows only when it is in the list that
 * shows; read the insight pull requests of the repo when the owner wants them on Review requests.
 */
export function insightRows(
  repo: string,
  links: Read<LinksFile> | null,
  prs: readonly PullRequest[],
  states: ReadonlyMap<number, string> = new Map(),
): InsightRow[] {
  const open = new Map(
    prs
      .filter(pr => pr.repo === repo && isInsightPr(pr))
      .map(pr => [pr.head.slice(HEAD.length), pr]),
  )
  const rows = Object.entries(links?.insights ?? {}).map(([id, group]) => {
    const live = open.get(id)
    open.delete(id)
    return groupRow(id, group, live, states)
  })
  for (const [id, pr] of open) rows.push(prRow(id, pr))
  return rows.sort((a, b) => rank(a.state) - rank(b.state))
}

/**
 * The URLs of the open insight pull requests that the user did not see (FR-25). Only a live open
 * counts: a recorded Open with no live state can be a pull request that merged.
 */
export const newInsights = (rows: readonly InsightRow[], seen: ReadonlySet<string>): string[] =>
  rows.flatMap(row =>
    row.state === 'open' && row.live && row.pr && !seen.has(row.pr) ? [row.pr] : [],
  )

/** The text of the badge, for example "1 insight" (FR-25). */
export const insightBadge = (count: number): string =>
  `${count} ${count === 1 ? 'insight' : 'insights'}`
