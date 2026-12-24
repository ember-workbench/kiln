// The views of the issue list and the issue panel (Kiln Tracker WI-13): pure reads of a team
// document. The app gives the words; these functions give the numbers.
import {
  liveTimes,
  checkEstimate,
  PlaceMode,
  compareIds,
  rangeCheck,
  schedule,
  StateCategory,
  TEAM_DEFAULT_ESTIMATE,
  teamHistory,
  type Estimate,
  type EstimateInput,
  type LiveRecord,
  type RangeTally,
  type StickItem,
  type TeamHistory,
} from '@kiln/tracker'
import { RelationKind, StageMark } from './enums.ts'
import type { WorkflowState } from './schema.ts'
import type { Issue, StateChange, TeamDoc } from './team-doc.ts'

const DAY = 86_400_000

/** The list keeps a Live or a Canceled issue for this many days after its last move. */
export const LIST_DAYS = 14

/** An issue with its display key and its state in the workflow. */
export interface IssueRow extends Issue {
  /** The key that Kiln shows: KLN-new until the first sync (FR-9). */
  display: string
  category: StateCategory
  stateName: string
}

const CLOSED: readonly StateCategory[] = [StateCategory.Live, StateCategory.Canceled]
const IN_FLIGHT: readonly StateCategory[] = [
  StateCategory.Backlog,
  StateCategory.Todo,
  StateCategory.Started,
  StateCategory.Review,
]

const stateOf = (workflow: readonly WorkflowState[], id: string): WorkflowState =>
  workflow.find(state => state.id === id) ?? workflow[0]!

/** The full estimate of an issue, or null when a number is missing or wrong. */
export const fullEstimate = (estimate: EstimateInput): Estimate | null =>
  checkEstimate(estimate).length === 0 ? (estimate as Estimate) : null

/** Each issue of the team, with its display key and its state. */
export function issueRows(doc: TeamDoc): IssueRow[] {
  const team = doc.team()
  const prefix = team.key ?? 'Issue'
  return doc.issues().issues.map(issue => {
    const state = stateOf(team.workflow, issue.state)
    return {
      ...issue,
      display: issue.key ?? `${prefix}-new`,
      category: state.category,
      stateName: state.name,
    }
  })
}

/** The issues of the list: each open issue, and the Live or Canceled ones of the last 14 days. */
export function listedIssues(doc: TeamDoc, now: number): IssueRow[] {
  const lastMove = new Map<string, number>()
  for (const change of doc.history()) lastMove.set(change.issue, change.at)
  return issueRows(doc).filter(
    row =>
      !CLOSED.includes(row.category) ||
      now - (lastMove.get(row.id) ?? row.createdAt) <= LIST_DAYS * DAY,
  )
}

/** The work in flight, and the issues that wait in Triage with no full estimate. */
export function inFlight(doc: TeamDoc): {
  count: number
  medians: number
  triage: number
  unestimated: number
} {
  const rows = issueRows(doc)
  const flying = rows.filter(row => IN_FLIGHT.includes(row.category))
  const triage = rows.filter(row => row.category === StateCategory.Triage)
  return {
    count: flying.length,
    medians: flying.reduce((sum, row) => sum + (row.estimate.median ?? 0), 0),
    triage: triage.length,
    unestimated: triage.filter(row => fullEstimate(row.estimate) === null).length,
  }
}

/* The stages of an issue ------------------------------------------------------------------- */

/** The stages up to Live that the panel shows. Merged is the Done category. */
export const STAGES: readonly { category: StateCategory; label: string }[] = [
  { category: StateCategory.Started, label: 'In progress' },
  { category: StateCategory.Review, label: 'In review' },
  { category: StateCategory.Done, label: 'Merged' },
  { category: StateCategory.InRelease, label: 'In release' },
  { category: StateCategory.Live, label: 'Live' },
]

/** Merged and Live are moments: they have no days. */
const NO_DAYS: readonly StateCategory[] = [StateCategory.Done, StateCategory.Live]

export interface Stage {
  label: string
  state: StageMark
  /** The whole days in the stage, or so far for the stage now. Part of a day counts as one. */
  days: number | null
}

const wholeDays = (ms: number) => Math.max(1, Math.round(ms / DAY))

/** The first time that the history of an issue enters each category. */
function entries(changes: readonly StateChange[], workflow: readonly WorkflowState[]) {
  const first = new Map<StateCategory, number>()
  for (const change of changes) {
    const category = stateOf(workflow, change.to).category
    if (!first.has(category)) first.set(category, change.at)
  }
  return first
}

/** The stages of an issue, with the days of each from its history (FR-11). */
export function stagesOf(doc: TeamDoc, id: string, now: number): Stage[] {
  const team = doc.team()
  const issue = doc.issue(id)
  const current = issue ? stateOf(team.workflow, issue.state).category : StateCategory.Triage
  const at = STAGES.findIndex(stage => stage.category === current)
  const entered = entries(doc.history(id), team.workflow)
  return STAGES.map(({ category, label }, index) => {
    const start = entered.get(category)
    if (index > at || at < 0) return { label, state: StageMark.Next, days: null }
    const timed = start !== undefined && !NO_DAYS.includes(category)
    if (index === at)
      return { label, state: StageMark.Now, days: timed ? wholeDays(now - start) : null }
    const end = STAGES.slice(index + 1)
      .map(stage => entered.get(stage.category))
      .find(time => time !== undefined)
    return {
      label,
      state: StageMark.Done,
      days: timed && end !== undefined ? wholeDays(end - start) : null,
    }
  })
}

/* The history of the team (FR-24 and FR-25) ------------------------------------------------ */

/** True when the row is in the project and the cycle of the scope. A missing part takes each row. */
export const inScope = (row: IssueRow, scope: StickScope): boolean =>
  (scope.project == null || row.project === scope.project) &&
  (scope.cycle == null || row.cycle === scope.cycle)

/** The record of a Live issue, or null when its history has no start, no merge or no Live. */
function recordOf(estimate: Estimate, entered: ReturnType<typeof entries>): LiveRecord | null {
  const startedAt = entered.get(StateCategory.Started)
  const mergedAt = entered.get(StateCategory.Done) ?? entered.get(StateCategory.InRelease)
  const liveAt = entered.get(StateCategory.Live)
  if (startedAt === undefined || mergedAt === undefined || liveAt === undefined) return null
  const reviewAt = entered.get(StateCategory.Review) ?? null
  return { estimate, startedAt, reviewAt, mergedAt, liveAt }
}

/** Each Live issue with a full estimate and a start, as a record of the forecast. */
export function liveRecords(doc: TeamDoc, scope: StickScope = {}): LiveRecord[] {
  const team = doc.team()
  return issueRows(doc).flatMap(row => {
    const estimate = fullEstimate(row.estimate)
    if (row.category !== StateCategory.Live || !estimate || !inScope(row, scope)) return []
    return recordOf(estimate, entries(doc.history(row.id), team.workflow)) ?? []
  })
}

const checkOf = (records: readonly LiveRecord[]) => rangeCheck(records)

/** How many Live issues landed inside their range (FR-25). */
export function rangeTally(doc: TeamDoc): RangeTally {
  const records = liveRecords(doc)
  const { count, inside, rate } =
    records.length === 0 ? { count: 0, inside: 0, rate: 0 } : checkOf(records)
  return { count, inside, rate }
}

/** The days from the start to Live of a Live record: the real time of its estimate. */
export const liveDays = (record: LiveRecord): number => (record.liveAt - record.startedAt) / DAY

/** The records that took longer than their pessimistic time. */
export const overMax = (records: readonly LiveRecord[]): number =>
  records.filter(record => liveDays(record) > record.estimate.max).length

/**
 * The days to Live of the Live issues with this likely time, how many landed inside their range,
 * and how many went over their pessimistic time.
 */
export function sizeHint(
  doc: TeamDoc,
  median: number,
): { count: number; inside: number; over: number; p10: number; p50: number; p90: number } | null {
  const records = liveRecords(doc)
  const times = liveTimes(records, median)
  const size = times && checkOf(records).sizes.find(s => s.median === median)
  if (!times || !size) return null
  const round = (days: number) => Math.round(days * 2) / 2
  return {
    count: size.count,
    inside: size.inside,
    over: overMax(records.filter(record => record.estimate.median === median)),
    p10: round(times.p10),
    p50: round(times.p50),
    p90: round(times.p90),
  }
}

/* The effect on the plan (FR-4 and FR-5) --------------------------------------------------- */

export interface PlanEffect {
  /** The plan end moves by 0 to this many points when the issue takes its maximum. */
  upTo: number
  critical: boolean
  slack: number
}

/**
 * The effect of the range of an issue on the end of its project: the maximum over the median,
 * less the slack of its bar in what is left. Null for an issue with no project, no full estimate
 * or no bar.
 */
export function planEffect(doc: TeamDoc, id: string): PlanEffect | null {
  const rows = issueRows(doc)
  const issue = rows.find(row => row.id === id)
  const estimate = issue && fullEstimate(issue.estimate)
  if (!issue?.project || !estimate) return null
  const plan = rows.filter(
    row => row.project === issue.project && row.category !== StateCategory.Canceled,
  )
  const ids = new Set(plan.map(row => row.id))
  const blocks = doc.relations().filter(r => r.kind === RelationKind.Blocks)
  const { bars } = schedule(
    plan.map(row => ({
      id: row.id,
      team: doc.team().key ?? '',
      state: row.category,
      estimate: fullEstimate(row.estimate),
      blockers: blocks.filter(r => r.to === row.id && ids.has(r.from)).map(r => r.from),
    })),
    { mode: PlaceMode.Blockers, defaultEstimate: TEAM_DEFAULT_ESTIMATE, remaining: true },
  )
  const bar = bars.find(b => b.id === id)
  if (!bar || bar.slack === null || bar.length === 0) return null
  return {
    upTo: Math.max(0, estimate.max - estimate.median - bar.slack),
    critical: bar.critical,
    slack: bar.slack,
  }
}

/* The story stick over issues (FR-16) ------------------------------------------------------ */

/** The lane of an issue with no assignee. */
export const NO_ASSIGNEE = 'No one'

/** The issues of a stick: a project or a cycle. */
export interface StickScope {
  project?: string | null | undefined
  cycle?: string | null | undefined
}

export interface IssueStick {
  /** The items of the stick: the ID is the display key, and the team is the lane: the assignee. */
  items: StickItem[]
  /** The ID of the issue of each display key. */
  ids: Record<string, string>
  /** The key of the team, for the words of the forecast. */
  team: string
  history: TeamHistory
  tally: RangeTally
}

/**
 * The issues of a project or a cycle as the items of the story stick (FR-16), with the history
 * and the range check of the team for the forecast panel (FR-24, FR-25). A Canceled issue has no
 * bar. Each assignee is a lane, so a move to another lane assigns the issue.
 */
export function issueStick(doc: TeamDoc, scope: StickScope): IssueStick {
  const rows = issueRows(doc).filter(
    row => row.category !== StateCategory.Canceled && inScope(row, scope),
  )
  const display = new Map(rows.map(row => [row.id, row.display]))
  const blocks = doc.relations().filter(r => r.kind === RelationKind.Blocks)
  const items = rows
    .map(row => ({
      id: row.display,
      title: row.title,
      team: row.assignee ?? NO_ASSIGNEE,
      state: row.category.value,
      estimate:
        row.estimate.median == null
          ? null
          : {
              min: row.estimate.min ?? null,
              median: row.estimate.median,
              max: row.estimate.max ?? null,
            },
      blockers: blocks
        .filter(r => r.to === row.id && display.has(r.from))
        .map(r => display.get(r.from)!),
    }))
    .sort((a, b) => compareIds(a.id, b.id))
  const records = liveRecords(doc)
  return {
    items,
    ids: Object.fromEntries(rows.map(row => [row.display, row.id])),
    team: doc.team().key ?? doc.team().name,
    history: teamHistory(records),
    tally: rangeTally(doc),
  }
}
