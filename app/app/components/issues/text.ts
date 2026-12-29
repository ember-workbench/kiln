// The words of the issues and of the issue panel (Kiln Tracker WI-13), from the views of
// `@kiln/tracker-docs`. The Issues design board gives each sentence.
import {
  describeDuration,
  StateCategory,
  type EstimateInput,
  type Forecast,
  type RangeTally,
} from '@kiln/tracker'
import {
  ActorKind,
  IssueDimension,
  NONE,
  Priority,
  type BulkReport,
  type IssueRow,
  type PlanEffect,
  type StateChange,
  type TeamDoc,
  type WorkflowState,
} from '@kiln/tracker-docs'

import { SyncState } from 'kiln/enums'
import { shortDays } from './short-days.ts'

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** "1 day", "2.5 days": see `shortDays`. */
const dayWords = (days: number) => plural(shortDays(days), 'day', 'days')

export const PRIORITY: ReadonlyMap<Priority, { mark: string; name: string }> = new Map<
  Priority,
  { mark: string; name: string }
>([
  [Priority.Urgent, { mark: '!!!', name: 'Urgent' }],
  [Priority.High, { mark: '!!', name: 'High' }],
  [Priority.Medium, { mark: '!', name: 'Medium' }],
  [Priority.Low, { mark: '·', name: 'Low' }],
])

/** GitHub and Benchdog move an issue to In release and Live. A person cannot choose these. */
const MACHINE_STATES: readonly StateCategory[] = [StateCategory.InRelease, StateCategory.Live]

/** The states of the workflow that a person can choose. */
export const personStates = (workflow: readonly WorkflowState[]): WorkflowState[] =>
  workflow.filter(state => !MACHINE_STATES.includes(state.category))

/** The likely time and the range of a row in days, or "No estimate". */
export function times(estimate: EstimateInput): { median: string; range: string } {
  const { min, median, max } = estimate
  if (median == null) return { median: 'No estimate', range: '' }
  return {
    median: `${shortDays(median)} d`,
    range: min != null && max != null ? `${shortDays(min)}–${shortDays(max)}` : '',
  }
}

/** The note of a group: the count, and the sum of the medians if there is one. */
export function groupNote(rows: readonly IssueRow[]): string {
  const medians = rows.flatMap(row => (row.estimate.median == null ? [] : [row.estimate.median]))
  if (medians.length === 0) return String(rows.length)
  const sum = medians.reduce((a, b) => a + b, 0)
  return `${rows.length} · likely ${dayWords(sum)}`
}

/** An estimate is optional, so a team with no estimates reads only what waits in triage. */
export function inFlightNote(medians: number, triage: number): string {
  const waits =
    triage === 0
      ? 'No issue waits in triage.'
      : `${plural(triage, 'issue waits', 'issues wait')} in triage.`
  return medians === 0 ? waits : `Likely ${dayWords(medians)} in total. ${waits}`
}

export function rangeNote(tally: RangeTally, target: number): string {
  if (tally.count === 0) return 'No Live issue yet. The check starts with the first one.'
  const then =
    tally.rate < target ? 'so the range hints get wider' : 'so the range hints stay as they are'
  return `${tally.inside} of ${tally.count} Live issues landed inside their range, ${then}.`
}

/** The hint under the estimate fields, from the Live issues of that likely time (FR-25). */
export function hint(
  team: string,
  median: number | null | undefined,
  size: { count: number; over: number; p10: number; p50: number; p90: number } | null,
): string {
  if (median == null) return 'Optional. The forecast counts only the issues with an estimate.'
  // With no history of that size there is nothing to say.
  if (!size) return ''
  // The words of the Issues board: "10 of the 13 landed inside their range."
  const inside = size.count - size.over
  const range =
    inside === size.count
      ? size.count === 1
        ? 'The Live issue landed inside its range.'
        : `All ${size.count} landed inside their range.`
      : `${inside} of the ${size.count} landed inside their range.`
  return (
    `Issues of ${team} with a likely time of ${dayWords(median)} took ${size.p10} to ` +
    `${size.p90} days to Live, most ` +
    `likely ${size.p50} (${plural(size.count, 'Live issue', 'Live issues')}). ${range}`
  )
}

/**
 * The Plan card of the Issues board (FR-24): "1 to 3 weeks" and "Playwright driver: 15 of 18
 * days are left, most likely 1.5 weeks." With too little history, the card says so.
 */
export function planCard(
  name: string,
  progress: { done: number; left: number },
  forecast: Forecast | null,
  live: number,
): { big: string; note: string } {
  const days = shortDays(progress.left)
  const left = `${name}: ${days} of ${shortDays(progress.done + progress.left)} days are left`
  if (!forecast) return { big: 'The forecast runs', note: `${left}.` }
  if (!forecast.ready)
    return {
      big: `${days} days`,
      note: `${left}. A forecast needs ${forecast.need} Live issues, and the team has ${live}.`,
    }
  const d = describeDuration(forecast.days)
  return {
    big: `${d.min} to ${d.max} ${d.unit.value}`,
    note: `${left}, most likely ${d.median} ${d.unit.value}.`,
  }
}

export function effectText(effect: PlanEffect): string {
  const moves = `This range moves the plan end by 0 to ${dayWords(effect.upTo)}.`
  return effect.critical
    ? `${moves} It is on the critical path.`
    : `${moves} It has ${dayWords(effect.slack)} of slack.`
}

export function stageDays(days: number | null, now: boolean): string {
  if (days === null) return ''
  return `${dayWords(days)}${now ? ' so far' : ''}`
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
  return `${listWords(['You', ...logins])} edit now`
}

/** "1 issue" or "6 issues", the count of the tile In flight. */
export const issueCount = (count: number): string => plural(count, 'issue', 'issues')

/* The views of the issues (Tracker WI-20, FR-21) ------------------------------------------- */

/** The words of a group of issues with no value. */
const NO_KEY: ReadonlyMap<IssueDimension, string> = new Map<IssueDimension, string>([
  [IssueDimension.Assignee, 'No assignee'],
  [IssueDimension.Project, 'No project'],
])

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
    default:
      return key === NONE ? (NO_KEY.get(dimension) ?? 'No cycle') : key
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

/** The people that an issue can have: this person, the assignees, and each person with a role. */
export const peopleOf = (team: TeamDoc, rows: readonly IssueRow[], login: string): string[] =>
  [
    ...new Set([
      login,
      ...rows.flatMap(row => row.assignee ?? []),
      ...team.doc
        .map('roles')
        .entries()
        .map(([person]) => person),
    ]),
  ]
    .filter(Boolean)
    .sort()
