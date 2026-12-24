// The words of the insights of the estimates (Kiln Tracker WI-23, FR-25 and FR-26). The numbers
// come from `@kiln/tracker-docs`.
import { RANGE_TARGET, type Percentiles } from '@kiln/tracker'
import type { EstimateInsights, ScopeProgress } from '@kiln/tracker-docs'
import { shortDays } from '../issues/short-days.ts'

const percent = (share: number) => `${Math.round(share * 100)}%`
const tenth = (value: number) => Math.round(value * 10) / 10
const live = (count: number) => (count === 1 ? '1 Live issue' : `${count} Live issues`)
const issues = (count: number) => (count === 1 ? '1 issue' : `${count} issues`)

/** "Team HAR · 28 Live issues" or "Project Reporter · 5 Live issues". */
export function scopeLine(team: string, project: string | null, count: number): string {
  return `${project ? `Project ${project}` : `Team ${team}`} · ${live(count)}`
}

/** The range check of a scope, with the target and the width of the ranges (FR-25). */
export function checkWords(insights: EstimateInsights, name: string): string {
  if (insights.live === 0)
    return 'No Live issue yet. The check of the ranges starts with the first one.'
  const then =
    insights.rate < RANGE_TARGET
      ? 'so the range hints get wider'
      : 'so the range hints stay as they are'
  return (
    `${insights.inside} of ${insights.live} Live issues of ${name} landed inside their range: ` +
    `${percent(insights.rate)}. The target is ${percent(RANGE_TARGET)}, ${then}. The pessimistic ` +
    `time is ${tenth(insights.width)} times the optimistic time, as a median. The team takes ` +
    `${tenth(insights.bias)} times its likely time to Live, as a median.`
  )
}

/** "2 to 8 days, most likely 4", or "2 days" when the times do not spread. */
export function daysWords(days: Percentiles): string {
  if (days.p10 === days.p90) return days.p10 === 1 ? '1 day' : `${days.p10} days`
  return `${days.p10} to ${days.p90} days, most likely ${days.p50}`
}

export const insideWords = (inside: number, count: number): string =>
  `${inside} (${percent(count === 0 ? 0 : inside / count)})`

/** "0 of 18 days done · 18 left · 5 issues", or "No issues" (FR-26). */
export function progressWords(progress: ScopeProgress): string {
  if (progress.issues === 0) return 'No issues'
  const unestimated =
    progress.unestimated === 0 ? '' : ` · ${progress.unestimated} with no estimate`
  return (
    `${shortDays(progress.done)} of ${shortDays(progress.done + progress.left)} days done · ` +
    `${shortDays(progress.left)} left · ` +
    `${issues(progress.issues)}${unestimated}`
  )
}

export const donePercent = (progress: ScopeProgress): number =>
  progress.done + progress.left === 0
    ? 0
    : Math.round((progress.done / (progress.done + progress.left)) * 100)
