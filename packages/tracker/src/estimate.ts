// The three-point estimate of an item (Kiln Tracker PRD FR-5), in calendar days from the start to
// Live (time-estimates plan, D1 and D2). The minimum is the optimistic time (the 10th percentile),
// the median is the likely time and the maximum is the pessimistic time (the 90th percentile, DEC-1).
import { EstimateProblem } from './enums.ts'

export interface Estimate {
  min: number
  median: number
  max: number
}

/** An estimate in a form: a field can be empty. */
export interface EstimateInput {
  min?: number | null | undefined
  median?: number | null | undefined
  max?: number | null | undefined
}

/** The problems of an estimate (FR-5 and FR-9). No problem: the estimate is good. */
export function checkEstimate(input: EstimateInput): EstimateProblem[] {
  const { min, median, max } = input
  if (min == null || median == null || max == null) return [EstimateProblem.Missing]
  const numbers = [min, median, max]
  const problems: EstimateProblem[] = []
  if (numbers.some(value => !Number.isFinite(value) || value <= 0))
    problems.push(EstimateProblem.NotPositive)
  if (min > median) problems.push(EstimateProblem.MinOverMedian)
  if (median > max) problems.push(EstimateProblem.MedianOverMax)
  return problems
}

const DAYS_OF_UNIT: Readonly<Record<string, number>> = { h: 1 / 24, d: 1, w: 7 }

/** The days of a time as a person types it: "2", "1.5", "6h", "2d" or "1w". Null for other text. */
export function parseDays(text: string): number | null {
  const match = /^(\d+(?:\.\d+)?)\s*([hdw]?)$/i.exec(text.trim())
  if (!match) return null
  return Number(match[1]) * DAYS_OF_UNIT[(match[2] || 'd').toLowerCase()]!
}

/** A time for a label: hours under 1 day, else days, whole above 10 and to the half day under. */
export function formatDays(days: number): string {
  if (days > 0 && days < 1) return `${Math.round(days * 24)} h`
  return `${days >= 10 ? Math.round(days) : Math.round(days * 2) / 2} d`
}

/** A generator of numbers from 0 to 1, from a seed. */
export type Random = () => number

/**
 * A seeded generator (mulberry32), so the same plan and the same seed give the same range in
 * Kiln, on the server and in skillsaw (NFR-2).
 */
export function createRandom(seed: number): Random {
  let state = seed | 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A draw from the standard normal distribution (Box–Muller), with two numbers of `random`. */
function normal(random: Random): number {
  let u = 0
  while (u === 0) u = random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random())
}

/** The z score of the 90th percentile of the normal distribution. */
const Z90 = 1.2816

/**
 * A draw from a three-point estimate: a log-normal with the median of the estimate, with one
 * spread under the median and one over it. The minimum is the 10th percentile, and the maximum is
 * the 90th percentile (DEC-1).
 */
export function drawEstimate(random: Random, estimate: Estimate): number {
  const { min, median, max } = estimate
  if (median === 0) return 0
  const z = normal(random)
  return median * Math.exp((z * (z < 0 ? Math.log(median / min) : Math.log(max / median))) / Z90)
}
