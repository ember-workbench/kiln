// The feature cycles of a team (Kiln Tracker WI-32, FR-32 to FR-36). A feature is one flag key
// and the issues that carry it (DEC-14). Its flag events come from the first source that has
// a history of the key, in the order of `configuredSources`. A key with no history at any source
// has the source GitHub deployments. The engine of @kiln/tracker gives the cycles, the metrics,
// the prediction and its check; this file only joins the parts and keeps the numbers.
import {
  CycleEventKind,
  CycleStage,
  backtest,
  cycleEventOfState,
  deliveryMetrics,
  featureCycle,
  predictFeature,
  signalsOf,
  type CycleEvent,
  type Estimate,
  type FeatureCycle,
  type PastFeature,
  type Percentiles,
  type PredictOptions,
  type StateChange,
} from '@kiln/tracker'
import type { CurrentWire, CycleRow, CyclesAnswer, PredictionWire, RunHistogram } from './cycles.ts'
import { FlagSourceKind, haltCoverage, withBake, type FlagHistory } from './source.ts'

const DAY = 86_400_000
/** The bars of the chart of the runs, as on the InsightsCycles board. */
const BARS = 12
/** The Live features that the chart of the cycles shows. */
const SHOWN = 12

/** One issue of the team that carries a flag key. */
export interface FeatureIssue {
  id: string
  team: string
  flag: string
  /** A full estimate, or null. An issue with no estimate adds no days. */
  estimate: Estimate | null
}

export interface CyclesInput {
  team: string
  /** The histories of each configured source, in the order of `configuredSources`. */
  histories: readonly FlagHistory[]
  issues: readonly FeatureIssue[]
  /** The changes of state of the issues, as state categories. */
  changes: readonly StateChange[]
  /** The guards and the approval of each flag, when its source gives them. */
  flags?: Readonly<Record<string, { guards: number; approval: boolean }>>
  now: number
  options?: PredictOptions
}

interface Feature {
  flag: string
  history: FlagHistory
  issues: FeatureIssue[]
  events: CycleEvent[]
  cycle: FeatureCycle
  past: PastFeature
  min: number
  max: number
}

const days = (from: number, to: number) => (to - from) / DAY

const isStep = (event: CycleEvent) => event.kind === CycleEventKind.Step
const isStop = (event: CycleEvent) =>
  event.kind === CycleEventKind.Halted || event.kind === CycleEventKind.Killed

/** The days from the first start of the feature to each event of a kind. */
function offsets(feature: Feature, test: (event: CycleEvent, exposure: number) => boolean) {
  const start = feature.cycle.startedAt ?? feature.cycle.firstStepAt ?? 0
  let exposure = 0
  const found: number[] = []
  for (const event of feature.events) {
    if (test(event, exposure)) found.push(days(start, event.at))
    if (event.kind === CycleEventKind.Step) exposure = event.exposure ?? 0
    if (isStop(event)) exposure = 0
  }
  return found
}

function rowOf(feature: Feature): CycleRow {
  const { cycle, history } = feature
  const noFlag = history.source === FlagSourceKind.Deployments
  const signals = cycle.signals
  return {
    flag: feature.flag,
    source: history.source.value,
    likelyDays: feature.past.signals.likelyDays,
    halts: history.source.halts ? signals.halts + signals.kills : null,
    ...cycle.days,
    total:
      cycle.liveAt !== null && cycle.startedAt !== null
        ? days(cycle.startedAt, cycle.liveAt)
        : null,
    steps: noFlag
      ? []
      : offsets(
          feature,
          (event, exposure) =>
            event.kind === CycleEventKind.Step && (event.exposure ?? 0) > exposure,
        ),
    haltsAt: offsets(feature, isStop),
  }
}

/** The runs in 12 bars. The width of a bar fits the P90 and some room after it. */
function histogramOf(runs: readonly number[], range: Percentiles): RunHistogram {
  const width = Math.max(1, Math.ceil((range.p90 * 1.25) / BARS))
  const counts = Array.from({ length: BARS }, () => 0)
  for (const run of runs) {
    const bar = Math.min(BARS, Math.max(1, Math.ceil(run / width)))
    counts[bar - 1] = (counts[bar - 1] ?? 0) + 1
  }
  return { width, counts }
}

/** The history of a key at the first source that has one, else the source GitHub deployments. */
const historyOf = (flag: string, histories: readonly FlagHistory[]): FlagHistory =>
  histories.find(h => h.key === flag) ?? {
    key: flag,
    source: FlagSourceKind.Deployments,
    fromStart: true,
    events: [],
  }

/** The events of the flag and of its issues, in the order of time. */
function eventsOf(history: FlagHistory, ids: ReadonlySet<string>, input: CyclesInput) {
  return [
    ...withBake(history.events, { now: input.now }),
    ...input.changes
      .filter(change => ids.has(change.issue))
      .flatMap(change => cycleEventOfState(change) ?? []),
  ].sort((a, b) => a.at - b.at)
}

function featureOf(flag: string, issues: FeatureIssue[], input: CyclesInput): Feature {
  const history = historyOf(flag, input.histories)
  const ids = new Set(issues.map(issue => issue.id))
  const events = eventsOf(history, ids, input)
  const cycle = featureCycle(events, { issues: [...ids] })
  const estimated = issues.flatMap(issue =>
    issue.estimate ? [{ estimate: issue.estimate, team: issue.team }] : [],
  )
  const signals = signalsOf(estimated, {
    ...input.flags?.[flag],
    halts: cycle.signals.halts + cycle.signals.kills,
  })
  const estimates = estimated.map(e => e.estimate)
  const sum = (field: 'min' | 'max') =>
    estimates.reduce((total, estimate) => total + estimate[field], 0)
  const past = { flag, signals, estimates, cycle }
  return { flag, history, issues, events, cycle, past, min: sum('min'), max: sum('max') }
}

function featuresOf(input: CyclesInput): Feature[] {
  const byFlag = new Map<string, FeatureIssue[]>()
  for (const issue of input.issues)
    byFlag.set(issue.flag, [...(byFlag.get(issue.flag) ?? []), issue])
  return [...byFlag].map(([flag, issues]) => featureOf(flag, issues, input))
}

const IN_FLIGHT: readonly CycleStage[] = [
  CycleStage.Build,
  CycleStage.Wait,
  CycleStage.Rollout,
  CycleStage.Bake,
]

/** The feature that is furthest in its cycle. A tie goes to the feature that got there first. */
function nowOf(features: readonly Feature[]): Feature | undefined {
  return features
    .filter(feature => IN_FLIGHT.includes(feature.cycle.stage))
    .sort(
      (a, b) =>
        b.cycle.stage.order - a.cycle.stage.order ||
        (a.cycle.stageAt ?? 0) - (b.cycle.stageAt ?? 0) ||
        (a.flag < b.flag ? -1 : 1),
    )[0]
}

/** The estimates of the issues of the feature that have not merged. */
function remainingOf(feature: Feature): Estimate[] {
  const merged = new Set(
    feature.events.flatMap(event =>
      event.kind === CycleEventKind.Merged && event.issue ? [event.issue] : [],
    ),
  )
  return feature.issues.flatMap(issue =>
    issue.estimate && !merged.has(issue.id) ? [issue.estimate] : [],
  )
}

/** The prediction of the feature now, with the rows of the past features that are most like it. */
function predictionOf(
  feature: Feature,
  past: readonly Feature[],
  input: CyclesInput,
): PredictionWire {
  const { flag, cycle } = feature
  const { signals } = feature.past
  const prediction = predictFeature(
    { flag, signals, cycle, remaining: remainingOf(feature), now: input.now },
    past.map(p => p.past),
    input.options,
  )
  if (!prediction.ready) {
    const { live, need } = prediction
    const none = { days: null, rollout: null, bake: null, neighbours: [], histogram: null }
    return { ready: false, live, need, ...none, beyond: false, runs: 0 }
  }
  const byFlag = new Map(past.map(p => [p.flag, p]))
  return {
    ready: true,
    live: past.length,
    need: 0,
    days: prediction.days,
    rollout: prediction.stages.rollout,
    bake: prediction.stages.bake,
    neighbours: prediction.neighbours.flatMap(near => {
      const found = byFlag.get(near.flag)
      return found ? [rowOf(found)] : []
    }),
    beyond: prediction.beyond,
    histogram: histogramOf(prediction.runs, prediction.days),
    runs: prediction.runs.length,
  }
}

/** The exposure of the last step, also after a halt, and true when a halt or a kill came last. */
function rolloutOf({ events }: Feature) {
  const last = events.findLast(event => isStep(event) || isStop(event))
  return {
    exposure: events.findLast(isStep)?.exposure ?? 0,
    halted: last !== undefined && isStop(last),
    killed: last?.kind === CycleEventKind.Killed,
  }
}

function currentOf(feature: Feature, past: readonly Feature[], input: CyclesInput): CurrentWire {
  const { stage, stageAt } = feature.cycle
  const { spread: _spread, ...signals } = feature.past.signals
  return {
    flag: feature.flag,
    source: feature.history.source.value,
    stage: stage.value,
    elapsed: stageAt === null ? 0 : Math.max(0, days(stageAt, input.now)),
    ...rolloutOf(feature),
    row: rowOf(feature),
    signals: { ...signals, min: feature.min, max: feature.max },
    prediction: predictionOf(feature, past, input),
  }
}

/** The weeks from the first start of a feature to now: 1 or more. */
function weeksOf(features: readonly Feature[], now: number): number {
  const starts = features.flatMap(f => (f.cycle.startedAt === null ? [] : [f.cycle.startedAt]))
  return starts.length === 0 ? 1 : Math.max(1, Math.ceil(days(Math.min(...starts), now) / 7))
}

/** The delivery metrics of the team, with the count of the rollouts and of the halted ones. */
function metricsOf(features: readonly Feature[], weeks: number): CyclesAnswer['metrics'] {
  const cycles = features.map(feature => feature.cycle)
  const rolled = cycles.filter(cycle => cycle.firstStepAt !== null)
  return {
    ...deliveryMetrics(cycles, weeks),
    rollouts: rolled.length,
    halted: rolled.filter(({ signals }) => signals.halts + signals.kills > 0).length,
  }
}

/** How many Live features have a source that reports halts, and the sources that do not. */
function coverageOf(live: readonly Feature[]): CyclesAnswer['coverage'] {
  const silent = (FlagSourceKind.values as FlagSourceKind[]).filter(
    kind => !kind.halts && live.some(feature => feature.history.source === kind),
  )
  return {
    ...haltCoverage(live.map(feature => feature.history)),
    silent: silent.map(kind => kind.value),
  }
}

/** The feature cycles of a team: the answer of GET /cycles. */
export function cyclesOf(input: CyclesInput): CyclesAnswer {
  const features = featuresOf(input)
  const live = features.filter(feature => feature.cycle.liveAt !== null)
  const weeks = weeksOf(features, input.now)
  const now = nowOf(features)
  const newest = [...live].sort(
    (a, b) => (b.cycle.liveAt as number) - (a.cycle.liveAt as number) || (a.flag < b.flag ? -1 : 1),
  )
  return {
    team: input.team,
    weeks,
    features: features.length,
    metrics: metricsOf(features, weeks),
    coverage: coverageOf(live),
    current: now ? currentOf(now, live, input) : null,
    check: backtest(
      live.map(feature => feature.past),
      input.options,
    ),
    cycles: newest.slice(0, SHOWN).map(rowOf),
  }
}
