// The insights of the estimates (Kiln Tracker WI-23, FR-25 and FR-26): the range check, the
// build time and the ship time of each size, the progress of the projects and the cycles, and
// the issues in each state. Pure reads of a team document. The app gives the words.
import {
  percentilesOf,
  rangeCheck,
  StateCategory,
  teamHistory,
  type Percentiles,
} from '@kiln/tracker'
import { cycles, projects } from './planning.ts'
import type { TeamDoc } from './team-doc.ts'
import { buildDays, inScope, issueRows, liveRecords, overMax, type StickScope } from './views.ts'

const DAY = 86_400_000

/** The Live issues of one median. Times are in days, to the half day. */
export interface SizeInsight {
  median: number
  count: number
  inside: number
  over: number
  /** From the start to the merge. */
  build: Percentiles
  /** From the merge to Live. */
  ship: Percentiles
}

export interface EstimateInsights {
  /** The Live issues of the scope with a full estimate. */
  live: number
  inside: number
  rate: number
  /** The median of the maximum divided by the minimum. */
  width: number
  /** The median build time of one point of the whole team: the range check uses it. */
  daysPerPoint: number
  sizes: SizeInsight[]
}

const half = (days: number) => Math.round(days * 2) / 2
const daysOf = (values: number[]): Percentiles => {
  const { p10, p50, p90 } = percentilesOf(values.sort((a, b) => a - b))
  return { p10: half(p10), p50: half(p50), p90: half(p90) }
}

/**
 * The range check and the times of each size of the Live issues of a scope (FR-25, FR-26). The
 * build time of a point comes from the whole team, so a project gets the same check as its team.
 */
export function estimateInsights(doc: TeamDoc, scope: StickScope): EstimateInsights {
  const team = liveRecords(doc)
  const records = liveRecords(doc, scope)
  const daysPerPoint = team.length === 0 ? 0 : teamHistory(team).perPoint.median
  if (records.length === 0)
    return { live: 0, inside: 0, rate: 0, width: 0, daysPerPoint, sizes: [] }
  const check = rangeCheck(records, daysPerPoint)
  return {
    live: check.count,
    inside: check.inside,
    rate: check.rate,
    width: check.width,
    daysPerPoint,
    sizes: check.sizes.map(size => {
      const same = records.filter(record => record.estimate.median === size.median)
      return {
        median: size.median,
        count: size.count,
        inside: size.inside,
        over: overMax(same, daysPerPoint),
        build: daysOf(same.map(buildDays)),
        ship: daysOf(same.map(record => (record.liveAt - record.mergedAt) / DAY)),
      }
    }),
  }
}

/** The done and the remaining medians of a project or a cycle. */
export interface ScopeProgress {
  name: string
  /** The medians of the issues that are merged, in release or Live. */
  done: number
  /** The medians of the open issues. */
  left: number
  /** The issues that are not canceled. */
  issues: number
  /** The open issues with no median. */
  unestimated: number
}

function progressOfScope(doc: TeamDoc, name: string, scope: StickScope): ScopeProgress {
  const rows = issueRows(doc).filter(
    row => row.category !== StateCategory.Canceled && inScope(row, scope),
  )
  const sum = (list: typeof rows) => list.reduce((n, row) => n + (row.estimate.median ?? 0), 0)
  const open = rows.filter(row => !row.category.finished)
  return {
    name,
    done: sum(rows.filter(row => row.category.finished)),
    left: sum(open),
    issues: rows.length,
    unestimated: open.filter(row => row.estimate.median == null).length,
  }
}

/** The progress of each project and each cycle of the team (FR-26). */
export function progressOf(doc: TeamDoc): { projects: ScopeProgress[]; cycles: ScopeProgress[] } {
  return {
    projects: projects(doc).map(p => progressOfScope(doc, p.name, { project: p.name })),
    cycles: cycles(doc).map(c => progressOfScope(doc, c.name, { cycle: c.name })),
  }
}

/** The states of the flow, in their order of work. Canceled is not in the flow. */
export const FLOW: readonly { category: StateCategory; label: string }[] = [
  { category: StateCategory.Triage, label: 'Triage' },
  { category: StateCategory.Backlog, label: 'Backlog' },
  { category: StateCategory.Todo, label: 'Todo' },
  { category: StateCategory.Started, label: 'In progress' },
  { category: StateCategory.Review, label: 'In review' },
  { category: StateCategory.Done, label: 'Merged' },
  { category: StateCategory.InRelease, label: 'In release' },
  { category: StateCategory.Live, label: 'Live' },
]

/** The flow of the states: the issues of a scope in each state now (FR-26). */
export function stageCounts(
  doc: TeamDoc,
  scope: StickScope,
): { category: StateCategory; label: string; count: number }[] {
  const rows = issueRows(doc).filter(row => inScope(row, scope))
  return FLOW.map(({ category, label }) => ({
    category,
    label,
    count: rows.filter(row => row.category === category).length,
  }))
}
