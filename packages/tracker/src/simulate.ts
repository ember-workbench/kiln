// The range of a plan (Kiln Tracker PRD FR-6). A bar waits for its slowest blocker, so the span
// of the medians is too low. The engine places the plan many times, each time with a draw from
// the range of each item, and gives the percentiles of the span (DEC-7).
import { createRandom, drawEstimate, type Random } from './estimate.ts'
import {
  chainOfRun,
  placeRun,
  prepare,
  spanOfRun,
  type PlanItem,
  type Prepared,
  type PreparedNode,
  type ScheduleOptions,
} from './schedule.ts'

/** The runs of a simulation when the options give none. */
export const DEFAULT_RUNS = 2000

/** The seed of a simulation when the options give none. */
export const DEFAULT_SEED = 7

export interface SimulateOptions extends ScheduleOptions {
  runs?: number | undefined
  seed?: number | undefined
}

/** The 10th, 50th and 90th percentile of a number. */
export interface Percentiles {
  p10: number
  p50: number
  p90: number
}

/** The points of one bin of the runs of a plan, on the board Plan of the design canvas. */
export const BIN_POINTS = 1.5

/** The runs with a span from `from` (inclusive) to `to` (exclusive). */
export interface SpanBin {
  from: number
  to: number
  count: number
}

export interface SpanRange extends Percentiles {
  /** For each item, the share of runs in which it is on the chain that sets the span. */
  share: Record<string, number>
  /**
   * The spans of the runs from the 1st to the 95th percentile, in bins of BIN_POINTS. A Web Worker
   * sends the bins, not each span.
   */
  bins: SpanBin[]
}

/** Sorted spans in bins of `width`, from the whole number under the first span to the last span. */
export function histogramOf(sorted: readonly number[], width: number): SpanBin[] {
  if (sorted.length === 0) return []
  const start = Math.floor(sorted[0]!)
  const bins: SpanBin[] = []
  for (const span of sorted) {
    const at = Math.floor((span - start) / width)
    while (bins.length <= at)
      bins.push({
        from: start + bins.length * width,
        to: start + (bins.length + 1) * width,
        count: 0,
      })
    bins[at]!.count++
  }
  return bins
}

/** The percentiles of sorted numbers: the number at the place `p` of the list. 0 for no number. */
export function percentilesOf(sorted: readonly number[]): Percentiles {
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0
  return { p10: at(0.1), p50: at(0.5), p90: at(0.9) }
}

export interface RunOptions {
  runs: number
  seed: number
  /** The length of one item in one run. */
  length: (random: Random, node: PreparedNode) => number
  /** A length that comes after the last bar, for example the ship time. */
  after?: ((random: Random) => number) | undefined
  /** Count the chain that sets the span in each run. */
  share?: boolean | undefined
}

/** Places a prepared plan once for each run, and gives the sorted spans and the shares. */
export function runPlan(
  prepared: Prepared,
  options: RunOptions,
): { spans: number[]; share: Record<string, number> } {
  const random = createRandom(options.seed)
  const { order, nodeAt } = prepared
  const spans: number[] = []
  const counts = new Float64Array(order.length)
  const length = new Float64Array(order.length)
  for (let run = 0; run < options.runs; run++) {
    // The order of the draws is the order of the blockers, so each project draws the same numbers.
    for (let place = 0; place < order.length; place++)
      length[place] = options.length(random, nodeAt[place] as PreparedNode)
    const placed = placeRun(prepared, length)
    let span = spanOfRun(placed)
    if (options.after !== undefined) span += options.after(random)
    if (options.share === true)
      for (const place of chainOfRun(placed)) counts[place] = (counts[place] as number) + 1
    spans.push(span)
  }
  spans.sort((a, b) => a - b)
  const share: Record<string, number> = {}
  order.forEach((id, place) => {
    if ((counts[place] as number) > 0) share[id] = (counts[place] as number) / options.runs
  })
  return { spans, share }
}

/**
 * The range of the span of a plan, in points (FR-6). Finished work keeps its median, and in the
 * view of what is left it has no length. Each other item gets a draw from its range.
 */
export function simulate(items: readonly PlanItem[], options: SimulateOptions): SpanRange {
  const { spans, share } = simulateRuns(items, options)
  return rangeOf(spans, share)
}

/** The range of the sorted spans of the runs, with the shares and the bins. */
export function rangeOf(spans: readonly number[], share: Record<string, number>): SpanRange {
  // The bins hold the runs from the 1st to the 95th percentile: the long tail of the slowest runs
  // would make each bar too thin to read.
  const shown = spans.slice(Math.floor(0.01 * spans.length), Math.ceil(0.95 * spans.length))
  return { ...percentilesOf(spans), share, bins: histogramOf(shown, BIN_POINTS) }
}

/** The sorted spans of each run of `simulate`, and the shares: the bars of the plan end need them. */
export function simulateRuns(
  items: readonly PlanItem[],
  options: SimulateOptions,
): { spans: number[]; share: Record<string, number> } {
  const prepared = prepare(items, options)
  return runPlan(prepared, {
    runs: options.runs ?? DEFAULT_RUNS,
    seed: options.seed ?? DEFAULT_SEED,
    length: (random, node) =>
      node.gone
        ? 0
        : node.item.state.finished
          ? node.estimate.median
          : drawEstimate(random, node.estimate),
    share: true,
  })
}
