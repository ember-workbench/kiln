// The delivery forecast (Kiln Tracker PRD FR-24) and the check of the ranges (FR-25). The
// history of a team comes from its Live issues: the build time from In progress to the merge,
// the review time, and the ship time from the merge to Live. All times are calendar time
// (DEC-8), and a forecast is a length of time with no date (DEC-3).
import { DurationUnit, StateCategory } from './enums.ts'
import { drawEstimate, type Estimate } from './estimate.ts'
import { prepare, type PlanItem } from './schedule.ts'
import {
  DEFAULT_RUNS,
  DEFAULT_SEED,
  percentilesOf,
  runPlan,
  type Percentiles,
  type SimulateOptions,
} from './simulate.ts'

const DAY = 86_400_000

/** A team needs this many Live issues before Kiln gives a forecast (FR-24). */
export const FORECAST_MIN_LIVE = 20

/** The share of Live issues that must land inside their range (FR-25). */
export const RANGE_TARGET = 0.8

/** A Live issue: its estimate and the times of its stages, in milliseconds. */
export interface LiveRecord {
  estimate: Estimate
  /** The first move to a started state. */
  startedAt: number
  /** The first move to a review state, or null. */
  reviewAt: number | null
  mergedAt: number
  /** The move to Live: 100% in production for 24 hours with no halt (DEC-4). */
  liveAt: number
}

/**
 * The history of a team, in calendar days. Each stage has the 10th, 50th and 90th percentile as
 * an estimate, so a run draws from it as from the estimate of an item.
 */
export interface TeamHistory {
  live: number
  /** The build time of one point. */
  perPoint: Estimate
  /** The time from the first review to the merge. */
  review: Estimate
  /** The time from the merge to Live. */
  ship: Estimate
}

function estimateOf(values: number[]): Estimate {
  const { p10, p50, p90 } = percentilesOf([...values].sort((a, b) => a - b))
  return { min: p10, median: p50, max: p90 }
}

/** The history of a team from its Live issues (FR-24). */
export function teamHistory(records: readonly LiveRecord[]): TeamHistory {
  const days = (from: number, to: number) => (to - from) / DAY
  return {
    live: records.length,
    perPoint: estimateOf(
      records.map(record => days(record.startedAt, record.mergedAt) / record.estimate.median),
    ),
    review: estimateOf(
      records.flatMap(record =>
        record.reviewAt === null ? [] : [days(record.reviewAt, record.mergedAt)],
      ),
    ),
    ship: estimateOf(records.map(record => days(record.mergedAt, record.liveAt))),
  }
}

/** The share of the runs that land in this count of weeks or less. */
export interface Chance {
  weeks: number
  share: number
}

export type Forecast =
  | {
      ready: true
      days: Percentiles
      /** The days of each run, sorted: the chance to land reads them. */
      spans: number[]
      chances: Chance[]
    }
  | { ready: false; live: number; need: number }

/** The share of the sorted runs of a forecast that land within `days`. */
export function chanceWithin(spans: readonly number[], days: number): number {
  if (spans.length === 0) return 0
  let low = 0
  let high = spans.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (spans[mid]! <= days) low = mid + 1
    else high = mid
  }
  return low / spans.length
}

/**
 * The chance to land by each count of weeks, from 1 week to the week of the 90th percentile.
 * `days` is sorted.
 */
export function chancesOf(days: readonly number[]): Chance[] {
  if (days.length === 0) return []
  const last = Math.max(1, Math.ceil(percentilesOf(days).p90 / 7))
  return Array.from({ length: last }, (_, i) => ({
    weeks: i + 1,
    share: days.filter(day => day <= (i + 1) * 7).length / days.length,
  }))
}

/**
 * What is left of a plan, as calendar days (FR-24). Each run draws the points of each item that
 * is not finished and the build time of a point. An item in review draws the review time. The
 * last bar then draws a ship time. A team with fewer than 20 Live issues gets no forecast.
 */
export function forecast(
  items: readonly PlanItem[],
  history: TeamHistory,
  options: SimulateOptions,
): Forecast {
  if (history.live < FORECAST_MIN_LIVE)
    return { ready: false, live: history.live, need: FORECAST_MIN_LIVE }
  const prepared = prepare(items, { ...options, remaining: true })
  const { spans } = runPlan(prepared, {
    runs: options.runs ?? DEFAULT_RUNS,
    seed: options.seed ?? DEFAULT_SEED,
    length: (random, node) =>
      node.gone
        ? 0
        : node.item.state === StateCategory.Review
          ? drawEstimate(random, history.review)
          : drawEstimate(random, node.estimate) * drawEstimate(random, history.perPoint),
    after: random => drawEstimate(random, history.ship),
  })
  return { ready: true, days: percentilesOf(spans), spans, chances: chancesOf(spans) }
}

/** A forecast as a person reads it: whole days, or weeks to the half week. */
export interface Duration {
  min: number
  median: number
  max: number
  unit: DurationUnit
}

/** Days when the maximum is under 14 days, else weeks. Each number is 1 or more. */
export function describeDuration(days: Percentiles): Duration {
  const weeks = days.p90 >= 14
  const round = (value: number) =>
    Math.max(1, weeks ? Math.round((value / 7) * 2) / 2 : Math.round(value))
  return {
    min: round(days.p10),
    median: round(days.p50),
    max: round(days.p90),
    unit: weeks ? DurationUnit.Weeks : DurationUnit.Days,
  }
}

/** The words of a forecast: "lands in 1.5 to 4.5 weeks, most likely 2.5". */
export function sayDuration(duration: Duration): string {
  return `lands in ${duration.min} to ${duration.max} ${duration.unit.value}, most likely ${duration.median}`
}

/** How many Live issues landed inside their range, of how many. */
export interface RangeTally {
  count: number
  inside: number
  rate: number
}

/** The words of a check: "22 of 28 Live issues of HAR landed inside their range (79%). ..." */
export function sayRangeCheck(team: string, tally: RangeTally): string {
  const percent = (rate: number) => `${Math.round(rate * 100)}%`
  const next = tally.rate < RANGE_TARGET ? 'the range hints get wider' : 'the range hints stay'
  return `${tally.inside} of ${tally.count} Live issues of ${team} landed inside their range (${percent(tally.rate)}). The target is ${percent(RANGE_TARGET)}, so ${next}.`
}

/** The open item that sets the span most often, and its range in points. */
export interface SpanDriver {
  id: string
  share: number
  min: number
  max: number
}

/**
 * The open item with an estimate that sets the span in the most runs. Of two with the same share,
 * the item with the widest range: a smaller range for it makes the forecast shorter.
 */
export function spanDriver(
  items: readonly PlanItem[],
  share: Readonly<Record<string, number>>,
): SpanDriver | null {
  let best: SpanDriver | null = null
  for (const item of items) {
    const runs = share[item.id]
    if (item.state.finished || item.estimate === null || runs === undefined) continue
    const next = { id: item.id, share: runs, min: item.estimate.min, max: item.estimate.max }
    if (
      best === null ||
      runs > best.share ||
      (runs === best.share && next.max - next.min > best.max - best.min)
    )
      best = next
  }
  return best
}

/** The tally of one size: the issues with one median. */
export interface SizeCheck extends RangeTally {
  median: number
}

export interface RangeCheck extends RangeTally {
  /** The median of the maximum divided by the minimum: a wide range is easy to hit. */
  width: number
  sizes: SizeCheck[]
}

/**
 * How often a Live issue landed inside its range (FR-25). The build time of an issue is inside
 * when it is from the minimum to the maximum of its estimate, at `daysPerPoint` days for each
 * point (the median build time of one point of the team).
 */
export function rangeCheck(records: readonly LiveRecord[], daysPerPoint: number): RangeCheck {
  const isInside = (record: LiveRecord) => {
    const build = (record.mergedAt - record.startedAt) / DAY
    const { min, max } = record.estimate
    return build >= min * daysPerPoint && build <= max * daysPerPoint
  }
  const tally = (list: readonly LiveRecord[]): RangeTally => {
    const inside = list.filter(isInside).length
    return { count: list.length, inside, rate: list.length === 0 ? 0 : inside / list.length }
  }
  const medians = [...new Set(records.map(record => record.estimate.median))].sort((a, b) => a - b)
  const ratios = records
    .map(record => record.estimate.max / record.estimate.min)
    .sort((a, b) => a - b)
  return {
    ...tally(records),
    width: percentilesOf(ratios).p50,
    sizes: medians.map(median => ({
      median,
      ...tally(records.filter(record => record.estimate.median === median)),
    })),
  }
}

/** The build times in days of the Live issues with this median, for the hint of the form. */
export function buildTimes(records: readonly LiveRecord[], median: number): Percentiles | null {
  const builds = records
    .filter(record => record.estimate.median === median)
    .map(record => (record.mergedAt - record.startedAt) / DAY)
    .sort((a, b) => a - b)
  return builds.length === 0 ? null : percentilesOf(builds)
}
