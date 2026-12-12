// The words of the issues and of the issue panel (Kiln Tracker WI-13), from the views of
// `@kiln/tracker-docs`. The Issues design board gives each sentence.
import { describeDuration, type EstimateInput, type Forecast, type RangeTally } from '@kiln/tracker'
import {
  ActorKind,
  IssueDimension,
  NONE,
  Priority,
  type BulkReport,
  type IssueRow,
  type PlanEffect,
  type StateChange,
  type WorkflowState,
} from '@kiln/tracker-docs'

import { SyncState } from 'kiln/enums'

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export const PRIORITY: ReadonlyMap<Priority, { mark: string; name: string }> = new Map<
  Priority,
  { mark: string; name: string }
>([
  [Priority.Urgent, { mark: '!!!', name: 'Urgent' }],
  [Priority.High, { mark: '!!', name: 'High' }],
  [Priority.Medium, { mark: '!', name: 'Medium' }],
  [Priority.Low, { mark: '·', name: 'Low' }],
])

export function eyebrow(key: string, listed: number, triage: number): string {
  return `TEAM ${key} · ${plural(listed, 'ISSUE', 'ISSUES')} · ${triage} IN TRIAGE`
}

/** The median and the range of a row, or "No estimate". */
export function points(estimate: EstimateInput): { median: string; range: string } {
  const { min, median, max } = estimate
  if (median == null) return { median: 'No estimate', range: '' }
  return { median: `${median} pt`, range: min != null && max != null ? `${min}–${max}` : '' }
}

/** The note of a group: the count and the sum of the medians. */
export function groupNote(rows: readonly IssueRow[]): string {
  const medians = rows.flatMap(row => (row.estimate.median == null ? [] : [row.estimate.median]))
  if (medians.length === 0) return `${rows.length}, with no estimate`
  const sum = medians.reduce((a, b) => a + b, 0)
  return `${rows.length} · ${rows.length === 1 ? 'median' : 'medians'} ${sum} points`
}

export function inFlightNote(medians: number, unestimated: number): string {
  const waits =
    unestimated === 0
      ? 'No issue waits in triage with no estimate.'
      : `${plural(unestimated, 'issue waits', 'issues wait')} in triage with no estimate.`
  return `Medians ${medians} points. ${waits}`
}

export function rangeNote(tally: RangeTally, target: number): string {
  if (tally.count === 0) return 'No Live issue yet. The check starts with the first one.'
  const then =
    tally.rate < target ? 'so the range hints get wider' : 'so the range hints stay as they are'
  return `${tally.inside} of ${tally.count} Live issues landed inside their range, ${then}.`
}

/** The hint under the estimate fields, from the Live issues of that size (FR-25). */
export function hint(
  team: string,
  median: number | null | undefined,
  size: { count: number; over: number; p10: number; p50: number; p90: number } | null,
): string {
  if (median == null) return 'Set an estimate to put this issue in the forecast.'
  if (!size) return `No Live issue of ${team} has a median of ${median} points yet.`
  // The words of the Issues board: "None of the 7 went over their maximum."
  const over =
    size.over === 0
      ? `None of the ${size.count} went over their maximum.`
      : size.over === 1
        ? `1 of the ${size.count} went over its maximum.`
        : `${size.over} of the ${size.count} went over their maximum.`
  return (
    `${median}-point issues of ${team} took ${size.p10} to ${size.p90} days to merge, most ` +
    `likely ${size.p50} (${plural(size.count, 'Live issue', 'Live issues')}). ${over}`
  )
}

/**
 * The Plan card of the Issues board (FR-24): "1 to 3 weeks" and "Playwright driver: 15 of 18
 * points are left, most likely 1.5 weeks." With too little history, the card says so.
 */
export function planCard(
  name: string,
  progress: { done: number; left: number },
  forecast: Forecast | null,
  live: number,
): { big: string; note: string } {
  const left = `${name}: ${progress.left} of ${progress.done + progress.left} points are left`
  if (!forecast) return { big: 'The forecast runs', note: `${left}.` }
  if (!forecast.ready)
    return {
      big: `${progress.left} points`,
      note: `${left}. A forecast needs ${forecast.need} Live issues, and the team has ${live}.`,
    }
  const d = describeDuration(forecast.days)
  return {
    big: `${d.min} to ${d.max} ${d.unit.value}`,
    note: `${left}, most likely ${d.median} ${d.unit.value}.`,
  }
}

export function effectText(effect: PlanEffect): string {
  const moves = `This range moves the plan end by 0 to ${effect.upTo} points.`
  return effect.critical
    ? `${moves} It is on the critical path.`
    : `${moves} It has ${plural(effect.slack, 'point', 'points')} of slack.`
}

export function stageDays(days: number | null, now: boolean): string {
  if (days === null) return ''
  return `${plural(days, 'day', 'days')}${now ? ' so far' : ''}`
}

const ACTOR_NAMES: ReadonlyMap<ActorKind, string> = new Map<ActorKind, string>([
  [ActorKind.GitHub, 'GitHub'],
  [ActorKind.Benchdog, 'Benchdog'],
  [ActorKind.Server, 'Kiln'],
])

/** The entry of the activity for one change of state. */
export function moveText(change: StateChange, workflow: readonly WorkflowState[]): string {
  const who = ACTOR_NAMES.get(change.actor.kind) ?? change.actor.id
  const state = workflow.find(s => s.id === change.to)?.name ?? change.to
  return `${who} moved the issue to ${state}`
}

export function syncLabel(sync: SyncState, waiting: number): string {
  if (sync === SyncState.Synced) return 'Synced'
  if (sync === SyncState.Syncing) return 'Syncing'
  return `Offline · ${plural(waiting, 'edit waits', 'edits wait')}`
}

export function offlineTitle(waiting: number): string {
  return `Offline: ${plural(waiting, 'edit waits', 'edits wait')} to sync`
}

/** "the estimate of HAR-62 and the state of HAR-63", for the offline alert. */
export function listWords(words: readonly string[]): string {
  const unique = [...new Set(words)]
  if (unique.length <= 1) return unique[0] ?? ''
  return `${unique.slice(0, -1).join(', ')} and ${unique.at(-1)}`
}

export function presenceText(logins: readonly string[]): string {
  return `${listWords(['You', ...logins])} edit this issue now. Each field merges on its own, so you can both edit it.`
}

/* The views of the issues (Tracker WI-20, FR-21) ------------------------------------------- */

/** The words of the key of a group or a swimlane, for example "No assignee". */
export function keyLabel(
  dimension: IssueDimension,
  key: string,
  workflow: readonly WorkflowState[],
): string {
  switch (dimension) {
    case IssueDimension.State:
      return workflow.find(state => state.id === key)?.name ?? key
    case IssueDimension.Priority: {
      const priority = Priority.valueFor(key)
      return (priority && PRIORITY.get(priority)?.name) ?? 'No priority'
    }
    case IssueDimension.Assignee:
      return key === NONE ? 'No assignee' : key
    case IssueDimension.Project:
      return key === NONE ? 'No project' : key
    default:
      return key === NONE ? 'No cycle' : key
  }
}

/** The name of a dimension or a column, for example "Assignee". */
export const fieldName = (field: { value: string }): string =>
  field.value.charAt(0).toUpperCase() + field.value.slice(1)

/** The line of the sheet after a bulk edit: what changed, and why Kiln refused the others. */
export function bulkWords(report: BulkReport, keyOf: (id: string) => string): string {
  const changed = `Kiln changed ${plural(report.changed.length, 'issue', 'issues')}.`
  const refused = report.refused.map(r => `${keyOf(r.id)}: ${r.problem.word}`)
  return [changed, ...refused].join(' ')
}
