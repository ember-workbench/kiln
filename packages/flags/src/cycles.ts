// The answer of GET /cycles of the Kiln server (Kiln Tracker WI-32, FR-32 to FR-36): the
// feature cycles of one team, as a Millwork value. The server makes it with `cyclesOf`; the app
// only reads it and gives the words.
import {
  bool,
  defineValue,
  list,
  num,
  one,
  orNull,
  readValue,
  text,
  UnreadableAnswer,
} from '@kiln/github'

/** The P10, the median and the P90, in days. */
export interface DayRange {
  p10: number
  p50: number
  p90: number
}

/** The cycle of one feature, in days. A stage that is not over is null. */
export interface CycleRow {
  flag: string
  /** The value of its `FlagSourceKind`. */
  source: string
  /** The sum of the likely days of its issues. */
  likelyDays: number
  /** The halts and kills, or null when the source does not report halts. */
  halts: number | null
  build: number | null
  wait: number | null
  rollout: number | null
  bake: number | null
  /** The days from the first start to Live, or null before Live. */
  total: number | null
  /** The days from the first start to each rise of the exposure. */
  steps: number[]
  /** The days from the first start to each halt or kill. */
  haltsAt: number[]
}

/** The runs of a prediction in 12 bars. Bar n holds the runs of up to n times `width` days. */
export interface RunHistogram {
  width: number
  counts: number[]
}

export interface PredictionWire {
  /** False when the team has too few Live features (FR-34). */
  ready: boolean
  live: number
  need: number
  days: DayRange | null
  /** The days left in the rollout and the bake. */
  rollout: DayRange | null
  bake: DayRange | null
  /** The past features that the runs drew from, nearest first. */
  neighbours: CycleRow[]
  /** True when no past feature took as long in the current stage. */
  beyond: boolean
  histogram: RunHistogram | null
  runs: number
}

export interface SignalsWire {
  likelyDays: number
  /** The sums of the minimums and of the maximums of the issues. */
  min: number
  max: number
  issues: number
  teams: number
  guards: number
  approval: boolean
  halts: number
}

/** The feature now: the feature that is furthest in its cycle, and its prediction. */
export interface CurrentWire {
  flag: string
  source: string
  /** The value of its `CycleStage`. */
  stage: string
  /** The days in the stage so far. */
  elapsed: number
  /** The exposure of the last step, from 0 to 1. A halt keeps the exposure before it. */
  exposure: number
  /** True when a halt or a kill stopped the rollout, and no step came after it. */
  halted: boolean
  /** True when the stop was a kill of a person, not a halt of a guard. */
  killed: boolean
  /** The days of each stage that is over. */
  row: CycleRow
  signals: SignalsWire
  prediction: PredictionWire
}

export interface MetricsWire {
  live: number
  perWeek: number
  ship: DayRange | null
  haltRate: number
  /** The features with a step in production, and those of them with a halt or a kill. */
  rollouts: number
  halted: number
  restore: DayRange | null
}

export interface CoverageWire {
  /** The Live features. */
  features: number
  /** The Live features whose source reports halts. */
  withHalts: number
  /** The sources of the Live features that report no halts, as `FlagSourceKind` values. */
  silent: string[]
}

export interface CyclesAnswer {
  team: string
  /** The weeks from the first start of a feature to now. */
  weeks: number
  /** The features of the team: each flag key that an issue carries. */
  features: number
  metrics: MetricsWire
  coverage: CoverageWire
  current: CurrentWire | null
  /** The check of the predictions (FR-35). */
  check: { count: number; inside: number; rate: number }
  /** The last 12 Live features, the newest first. */
  cycles: CycleRow[]
}

const RangeValue = defineValue<DayRange>('day-range', { p10: num(), p50: num(), p90: num() })

const RowValue = defineValue<CycleRow>('cycle-row', {
  flag: text(),
  source: text(),
  likelyDays: num(),
  halts: orNull(num()),
  build: orNull(num()),
  wait: orNull(num()),
  rollout: orNull(num()),
  bake: orNull(num()),
  total: orNull(num()),
  steps: list(num()),
  haltsAt: list(num()),
})

const HistogramValue = defineValue<RunHistogram>('run-histogram', {
  width: num(),
  counts: list(num()),
})

const PredictionValue = defineValue<PredictionWire>('cycle-prediction', {
  ready: bool(),
  live: num(),
  need: num(),
  days: orNull(one(RangeValue)),
  rollout: orNull(one(RangeValue)),
  bake: orNull(one(RangeValue)),
  neighbours: list(one(RowValue)),
  beyond: bool(),
  histogram: orNull(one(HistogramValue)),
  runs: num(),
})

const SignalsValue = defineValue<SignalsWire>('cycle-signals', {
  likelyDays: num(),
  min: num(),
  max: num(),
  issues: num(),
  teams: num(),
  guards: num(),
  approval: bool(),
  halts: num(),
})

const CurrentValue = defineValue<CurrentWire>('cycle-current', {
  flag: text(),
  source: text(),
  stage: text(),
  elapsed: num(),
  exposure: num(),
  halted: bool(),
  killed: bool(),
  row: one(RowValue),
  signals: one(SignalsValue),
  prediction: one(PredictionValue),
})

const MetricsValue = defineValue<MetricsWire>('cycle-metrics', {
  live: num(),
  perWeek: num(),
  ship: orNull(one(RangeValue)),
  haltRate: num(),
  rollouts: num(),
  halted: num(),
  restore: orNull(one(RangeValue)),
})

const CoverageValue = defineValue<CoverageWire>('cycle-coverage', {
  features: num(),
  withHalts: num(),
  silent: list(text()),
})

const CheckValue = defineValue<CyclesAnswer['check']>('cycle-check', {
  count: num(),
  inside: num(),
  rate: num(),
})

export const CyclesAnswerValue = defineValue<CyclesAnswer>('cycles-answer', {
  team: text(),
  weeks: num(),
  features: num(),
  metrics: one(MetricsValue),
  coverage: one(CoverageValue),
  current: orNull(one(CurrentValue)),
  check: one(CheckValue),
  cycles: list(one(RowValue)),
})

/** The answer of GET /cycles, or an error that names the bad field. */
export function readCyclesAnswer(raw: unknown): CyclesAnswer {
  try {
    return readValue(CyclesAnswerValue, raw).value as CyclesAnswer
  } catch (error) {
    if (error instanceof UnreadableAnswer)
      throw new Error(`Kiln cannot read the feature cycles: ${error.reason}.`, { cause: error })
    throw error
  }
}
