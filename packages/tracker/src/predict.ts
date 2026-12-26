// The prediction of a feature (Kiln Tracker PRD FR-34 and FR-35). Kiln finds the past features
// of the team that are most like the feature, by their signals (FR-33). Each run of the
// simulation takes one of them, and draws each stage that is left from it. A stage in progress
// draws only from the features that took longer than the time so far. So each new event of
// GitHub or Benchdog changes the prediction: a merge, a step, and a halt above all (DEC-13).
import { CycleStage } from './enums.ts'
import { createRandom, drawEstimate, type Estimate, type Random } from './estimate.ts'
import type { FeatureCycle, StageDays } from './cycles.ts'
import type { RangeTally } from './forecast.ts'
import { DEFAULT_RUNS, DEFAULT_SEED, percentilesOf, type Percentiles } from './simulate.ts'

const DAY = 86_400_000

/** A team needs this many Live features before Kiln predicts a feature (FR-34). */
export const PREDICT_MIN_FEATURES = 10

/** The number of past features that a prediction draws from (FR-34). */
export const DEFAULT_NEIGHBOURS = 10

/** The signals of a feature (FR-33). Each one is known before the feature starts, but the halts. */
export interface FeatureSignals {
  /** The sum of the likely days of its issues. */
  likelyDays: number
  /** The sum of the maximums over the sum of the minimums: the risk that the people see. */
  spread: number
  issues: number
  teams: number
  /** The Benchdog guards on its flag. */
  guards: number
  /** True when the production environment needs an approval for a change of the flag. */
  approval: boolean
  /** The halts and kills so far, or of the whole cycle for a past feature. */
  halts: number
}

/** The signals of a feature from its issues and its flag (FR-33). */
export function signalsOf(
  issues: readonly { estimate: Estimate; team: string }[],
  flag: { guards?: number; approval?: boolean; halts?: number } = {},
): FeatureSignals {
  const sum = (field: keyof Estimate) =>
    issues.reduce((total, issue) => total + issue.estimate[field], 0)
  const min = sum('min')
  return {
    likelyDays: sum('median'),
    spread: min > 0 ? sum('max') / min : 1,
    issues: issues.length,
    teams: new Set(issues.map(issue => issue.team)).size,
    guards: flag.guards ?? 0,
    approval: flag.approval ?? false,
    halts: flag.halts ?? 0,
  }
}

/** A Live feature of the team: its signals, the estimates of its issues and its cycle. */
export interface PastFeature {
  flag: string
  signals: FeatureSignals
  estimates: readonly Estimate[]
  cycle: FeatureCycle
}

/** A feature to predict, at the time `now`. */
export interface CurrentFeature {
  flag?: string
  signals: FeatureSignals
  cycle: FeatureCycle
  /** The estimates of the issues that have not merged. */
  remaining: readonly Estimate[]
  now: number
}

/** The signals as numbers. The halts count only when `withHalts` is true. */
function vectorOf(signals: FeatureSignals, withHalts: boolean): number[] {
  return [
    Math.log1p(signals.likelyDays),
    Math.log(signals.spread),
    Math.log1p(signals.issues),
    signals.teams,
    signals.guards,
    signals.approval ? 1 : 0,
    withHalts ? signals.halts : 0,
  ]
}

export interface Near {
  feature: PastFeature
  distance: number
}

/**
 * The `count` past features with the signals most like `signals`. Each signal is divided by its
 * spread in the history, so no unit wins. A tie goes to the flag key, in order.
 */
export function nearest(
  signals: FeatureSignals,
  history: readonly PastFeature[],
  count: number,
  withHalts: boolean,
): Near[] {
  const vectors = history.map(feature => vectorOf(feature.signals, withHalts))
  const target = vectorOf(signals, withHalts)
  const scales = target.map((_, at) => {
    const values = vectors.map(vector => vector[at] ?? 0)
    const mean = values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)
    const spread = Math.sqrt(
      values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, values.length),
    )
    return spread > 0 ? spread : 0
  })
  return history
    .map((feature, index) => ({
      feature,
      distance: Math.sqrt(
        target.reduce((sum, value, at) => {
          const scale = scales[at] ?? 0
          return scale === 0 ? sum : sum + ((value - (vectors[index]?.[at] ?? 0)) / scale) ** 2
        }, 0),
      ),
    }))
    .sort((a, b) => a.distance - b.distance || (a.feature.flag < b.feature.flag ? -1 : 1))
    .slice(0, count)
}

export interface PredictOptions {
  runs?: number
  seed?: number
  neighbours?: number
}

export interface StageRanges {
  build: Percentiles
  wait: Percentiles
  rollout: Percentiles
  bake: Percentiles
}

export type Prediction =
  | {
      ready: true
      stage: CycleStage
      /** The calendar days left to Live. */
      days: Percentiles
      /** The days left in each stage. */
      stages: StageRanges
      /** The past features that the runs drew from, nearest first. */
      neighbours: { flag: string; distance: number }[]
      /** True when no past feature took as long in the current stage. */
      beyond: boolean
      /** The days to Live of each run, in order: the chart of the runs. */
      runs: number[]
    }
  | { ready: false; live: number; need: number }

type TimedStage = 'wait' | 'rollout' | 'bake'
const TIMED: readonly [CycleStage, TimedStage][] = [
  [CycleStage.Wait, 'wait'],
  [CycleStage.Rollout, 'rollout'],
  [CycleStage.Bake, 'bake'],
]
const ZERO: Percentiles = { p10: 0, p50: 0, p90: 0 }
const daysOf = (days: StageDays, stage: TimedStage) => days[stage] ?? 0

/** The past features that the runs draw from, and what the feature did so far in its stage. */
interface Pool {
  features: readonly PastFeature[]
  /** The days so far in the current stage. */
  elapsed: number
  /** True when no past feature took as long in the current stage. */
  beyond: boolean
}

/** The nearest features that took longer in the current stage, else each one that did. */
function poolOf(
  cycle: FeatureCycle,
  now: number,
  near: readonly PastFeature[],
  live: readonly PastFeature[],
): Pool {
  const elapsed = cycle.stageAt === null ? 0 : Math.max(0, (now - cycle.stageAt) / DAY)
  const current = TIMED.find(([timed]) => timed === cycle.stage)?.[1]
  if (!current) return { features: near, elapsed, beyond: false }
  const longer = (list: readonly PastFeature[]) =>
    list.filter(past => daysOf(past.cycle.days, current) > elapsed)
  for (const list of [near, live]) {
    const features = longer(list)
    if (features.length > 0) return { features, elapsed, beyond: false }
  }
  return { features: near, elapsed, beyond: true }
}

/** One draw of the build that is left: the days for each likely day, times the likely days left. */
function drawBuild(random: Random, past: PastFeature, remaining: readonly Estimate[]): number {
  const { likelyDays } = past.signals
  const perDay = likelyDays > 0 ? (past.cycle.days.build ?? 0) / likelyDays : 0
  let days = 0
  for (const estimate of remaining) days += drawEstimate(random, estimate)
  return perDay * days
}

/** The days left of a stage in one run, from the time of the past feature for it. */
function daysLeft(stage: CycleStage, timed: CycleStage, past: number, pool: Pool): number {
  if (stage.order > timed.order) return 0
  if (stage !== timed) return past
  return pool.beyond ? 0 : Math.max(0, past - pool.elapsed)
}

/** The days left in each stage, and in total, of each run. */
function drawRuns(feature: CurrentFeature, pool: Pool, options: PredictOptions) {
  const { stage } = feature.cycle
  const random = createRandom(options.seed ?? DEFAULT_SEED)
  const parts = {
    build: [] as number[],
    wait: [] as number[],
    rollout: [] as number[],
    bake: [] as number[],
  }
  const totals: number[] = []
  const building = stage.order <= CycleStage.Build.order
  for (let run = 0; run < (options.runs ?? DEFAULT_RUNS); run++) {
    const past = pool.features[Math.floor(random() * pool.features.length)] as PastFeature
    const build = building ? drawBuild(random, past, feature.remaining) : 0
    parts.build.push(build)
    let total = build
    for (const [timed, name] of TIMED) {
      const left = daysLeft(stage, timed, daysOf(past.cycle.days, name), pool)
      parts[name].push(left)
      total += left
    }
    totals.push(total)
  }
  return { parts, totals }
}

const rangeOf = (values: number[]) => percentilesOf(values.sort((a, b) => a - b))

/**
 * The days left to Live of a feature (FR-34), from the past features most like it. A run takes
 * one of them. The build that is left is its build days for each likely day, times a draw of the
 * likely days that are left. Each later stage is its time for that stage. The current stage draws
 * only from the features that took longer than the time so far, and gives what is left.
 */
export function predictFeature(
  feature: CurrentFeature,
  history: readonly PastFeature[],
  options: PredictOptions = {},
): Prediction {
  const live = history.filter(past => past.cycle.liveAt !== null)
  if (live.length < PREDICT_MIN_FEATURES)
    return { ready: false, live: live.length, need: PREDICT_MIN_FEATURES }
  const { stage } = feature.cycle
  const withHalts = stage.order >= CycleStage.Rollout.order
  const count = Math.min(live.length, options.neighbours ?? DEFAULT_NEIGHBOURS)
  const near = nearest(feature.signals, live, count, withHalts)
  const neighbours = near.map(({ feature: past, distance }) => ({ flag: past.flag, distance }))
  if (stage.order >= CycleStage.Live.order) {
    const stages = { build: ZERO, wait: ZERO, rollout: ZERO, bake: ZERO }
    return { ready: true, stage, days: ZERO, stages, neighbours, beyond: false, runs: [] }
  }
  const nearFeatures = near.map(entry => entry.feature)
  const pool = poolOf(feature.cycle, feature.now, nearFeatures, live)
  const { parts, totals } = drawRuns(feature, pool, options)
  const days = rangeOf(totals)
  const stages = {
    build: rangeOf(parts.build),
    wait: rangeOf(parts.wait),
    rollout: rangeOf(parts.rollout),
    bake: rangeOf(parts.bake),
  }
  return { ready: true, stage, days, stages, neighbours, beyond: pool.beyond, runs: totals }
}

/** A past feature as it was at its start: Planned, with no halt and with each issue to do. */
const atStart = (past: PastFeature, now: number): CurrentFeature => ({
  signals: { ...past.signals, halts: 0 },
  cycle: { ...past.cycle, stage: CycleStage.Planned, stageAt: null },
  remaining: past.estimates,
  now,
})

/**
 * The check of the predictions (FR-35). Kiln predicts each past feature at its start, from the
 * features that were Live before it started, and counts the features that went Live inside the
 * range of the prediction.
 */
export function backtest(
  history: readonly PastFeature[],
  options: PredictOptions = {},
): RangeTally {
  const live = history
    .filter(past => past.cycle.liveAt !== null && past.cycle.startedAt !== null)
    .sort((a, b) => (a.cycle.startedAt as number) - (b.cycle.startedAt as number))
  let count = 0
  let inside = 0
  for (const past of live) {
    const startedAt = past.cycle.startedAt as number
    const known = live.filter(other => (other.cycle.liveAt as number) <= startedAt)
    if (known.length < PREDICT_MIN_FEATURES) continue
    const prediction = predictFeature(atStart(past, startedAt), known, options)
    if (!prediction.ready) continue
    const truth = ((past.cycle.liveAt as number) - startedAt) / DAY
    count += 1
    if (truth >= prediction.days.p10 && truth <= prediction.days.p90) inside += 1
  }
  return { count, inside, rate: count === 0 ? 0 : inside / count }
}
