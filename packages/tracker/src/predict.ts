// The prediction of a feature (Kiln Tracker PRD FR-34 and FR-35). Kiln finds the past features
// of the team that are most like the feature, by their signals (FR-33). Each run of the
// simulation takes one of them, and draws each stage that is left from it. A stage in progress
// draws only from the features that took longer than the time so far. So each new event of
// GitHub or Benchdog changes the prediction: a merge, a step, and a halt above all (DEC-13).
import { CycleStage } from './enums.ts'
import { createRandom, drawEstimate, type Estimate } from './estimate.ts'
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
  const near = nearest(
    feature.signals,
    live,
    Math.min(live.length, options.neighbours ?? DEFAULT_NEIGHBOURS),
    withHalts,
  )
  const neighbours = near.map(({ feature: past, distance }) => ({ flag: past.flag, distance }))
  if (stage.order >= CycleStage.Live.order)
    return {
      ready: true,
      stage,
      days: ZERO,
      stages: { build: ZERO, wait: ZERO, rollout: ZERO, bake: ZERO },
      neighbours,
      beyond: false,
      runs: [],
    }

  const elapsed =
    feature.cycle.stageAt === null ? 0 : Math.max(0, (feature.now - feature.cycle.stageAt) / DAY)
  const current = TIMED.find(([timed]) => timed === stage)?.[1]
  let pool = near.map(entry => entry.feature)
  let beyond = false
  if (current) {
    const longer = (list: readonly PastFeature[]) =>
      list.filter(past => daysOf(past.cycle.days, current) > elapsed)
    pool = longer(pool)
    if (pool.length === 0) pool = longer(live)
    if (pool.length === 0) {
      beyond = true
      pool = near.map(entry => entry.feature)
    }
  }

  const runs = options.runs ?? DEFAULT_RUNS
  const random = createRandom(options.seed ?? DEFAULT_SEED)
  const parts = {
    build: [] as number[],
    wait: [] as number[],
    rollout: [] as number[],
    bake: [] as number[],
  }
  const totals: number[] = []
  const building = stage.order <= CycleStage.Build.order
  for (let run = 0; run < runs; run++) {
    const past = pool[Math.floor(random() * pool.length)] as PastFeature
    let build = 0
    if (building) {
      const perDay =
        past.signals.likelyDays > 0 ? (past.cycle.days.build ?? 0) / past.signals.likelyDays : 0
      let days = 0
      for (const estimate of feature.remaining) days += drawEstimate(random, estimate)
      build = perDay * days
    }
    const left = (timed: CycleStage, name: TimedStage) =>
      stage.order > timed.order
        ? 0
        : stage === timed
          ? beyond
            ? 0
            : Math.max(0, daysOf(past.cycle.days, name) - elapsed)
          : daysOf(past.cycle.days, name)
    const wait = left(CycleStage.Wait, 'wait')
    const rollout = left(CycleStage.Rollout, 'rollout')
    const bake = left(CycleStage.Bake, 'bake')
    parts.build.push(build)
    parts.wait.push(wait)
    parts.rollout.push(rollout)
    parts.bake.push(bake)
    totals.push(build + wait + rollout + bake)
  }
  const range = (values: number[]) => percentilesOf(values.sort((a, b) => a - b))
  const days = range(totals)
  return {
    ready: true,
    stage,
    days,
    stages: {
      build: range(parts.build),
      wait: range(parts.wait),
      rollout: range(parts.rollout),
      bake: range(parts.bake),
    },
    neighbours,
    beyond,
    runs: totals,
  }
}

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
    const planned: FeatureCycle = {
      ...past.cycle,
      stage: CycleStage.Planned,
      stageAt: null,
    }
    const prediction = predictFeature(
      {
        signals: { ...past.signals, halts: 0 },
        cycle: planned,
        remaining: past.estimates,
        now: startedAt,
      },
      known,
      options,
    )
    if (!prediction.ready) continue
    const truth = ((past.cycle.liveAt as number) - startedAt) / DAY
    count += 1
    if (truth >= prediction.days.p10 && truth <= prediction.days.p90) inside += 1
  }
  return { count, inside, rate: count === 0 ? 0 : inside / count }
}
