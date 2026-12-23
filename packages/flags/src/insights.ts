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

/** The days from the first start of the feature to each event of a kind. */
function offsets(feature: Feature, test: (event: CycleEvent, exposure: number) => boolean) {
  const start = feature.cycle.startedAt ?? feature.cycle.firstStepAt ?? 0
  let exposure = 0
  const found: number[] = []
  for (const event of feature.events) {
    if (test(event, exposure)) found.push(days(start, event.at))
    if (event.kind === CycleEventKind.Step) exposure = event.exposure ?? 0
    if (event.kind === CycleEventKind.Halted || event.kind === CycleEventKind.Killed) exposure = 0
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
    haltsAt: offsets(
      feature,
      event => event.kind === CycleEventKind.Halted || event.kind === CycleEventKind.Killed,
    ),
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

function featuresOf(input: CyclesInput): Feature[] {
  const byFlag = new Map<string, FeatureIssue[]>()
  for (const issue of input.issues)
    byFlag.set(issue.flag, [...(byFlag.get(issue.flag) ?? []), issue])
  return [...byFlag].map(([flag, issues]) => {
    const history = input.histories.find(h => h.key === flag) ?? {
      key: flag,
      source: FlagSourceKind.Deployments,
      fromStart: true,
      events: [],
    }
    const ids = new Set(issues.map(issue => issue.id))
    const events = [
      ...withBake(history.events, { now: input.now }),
      ...input.changes
        .filter(change => ids.has(change.issue))
        .flatMap(change => cycleEventOfState(change) ?? []),
    ].sort((a, b) => a.at - b.at)
    const cycle = featureCycle(events, { issues: [...ids] })
    const estimated = issues.flatMap(issue =>
      issue.estimate ? [{ estimate: issue.estimate, team: issue.team }] : [],
    )
    const flagged = input.flags?.[flag]
    const signals = signalsOf(estimated, {
      guards: flagged?.guards ?? 0,
      approval: flagged?.approval ?? false,
      halts: cycle.signals.halts + cycle.signals.kills,
    })
    const sum = (field: 'min' | 'max') =>
      estimated.reduce((total, { estimate }) => total + estimate[field], 0)
    return {
      flag,
      history,
      issues,
      events,
      cycle,
      past: { flag, signals, estimates: estimated.map(e => e.estimate), cycle },
      min: sum('min'),
      max: sum('max'),
    }
  })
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

function currentOf(feature: Feature, past: readonly Feature[], input: CyclesInput): CurrentWire {
  const merged = new Set(
    feature.events.flatMap(event =>
      event.kind === CycleEventKind.Merged && event.issue ? [event.issue] : [],
    ),
  )
  const prediction = predictFeature(
    {
      flag: feature.flag,
      signals: feature.past.signals,
      cycle: feature.cycle,
      remaining: feature.issues.flatMap(issue =>
        issue.estimate && !merged.has(issue.id) ? [issue.estimate] : [],
      ),
      now: input.now,
    },
    past.map(p => p.past),
    input.options,
  )
  const rowsOf = new Map(past.map(p => [p.flag, p]))
  const wire: PredictionWire = prediction.ready
    ? {
        ready: true,
        live: past.length,
        need: 0,
        days: prediction.days,
        rollout: prediction.stages.rollout,
        bake: prediction.stages.bake,
        neighbours: prediction.neighbours.flatMap(near => {
          const found = rowsOf.get(near.flag)
          return found ? [rowOf(found)] : []
        }),
        beyond: prediction.beyond,
        histogram: histogramOf(prediction.runs, prediction.days),
        runs: prediction.runs.length,
      }
    : {
        ready: false,
        live: prediction.live,
        need: prediction.need,
        days: null,
        rollout: null,
        bake: null,
        neighbours: [],
        beyond: false,
        histogram: null,
        runs: 0,
      }
  const { signals } = feature.past
  // The exposure of the last step, also after a halt, and true when a halt or a kill came last.
  const rollout = feature.events.filter(
    event =>
      event.kind === CycleEventKind.Step ||
      event.kind === CycleEventKind.Halted ||
      event.kind === CycleEventKind.Killed,
  )
  const lastStep = rollout.filter(event => event.kind === CycleEventKind.Step).at(-1)
  return {
    flag: feature.flag,
    source: feature.history.source.value,
    stage: feature.cycle.stage.value,
    elapsed:
      feature.cycle.stageAt === null ? 0 : Math.max(0, days(feature.cycle.stageAt, input.now)),
    exposure: lastStep?.exposure ?? 0,
    halted: rollout.length > 0 && rollout.at(-1)?.kind !== CycleEventKind.Step,
    killed: rollout.at(-1)?.kind === CycleEventKind.Killed,
    row: rowOf(feature),
    signals: {
      likelyDays: signals.likelyDays,
      min: feature.min,
      max: feature.max,
      issues: signals.issues,
      teams: signals.teams,
      guards: signals.guards,
      approval: signals.approval,
      halts: signals.halts,
    },
    prediction: wire,
  }
}

/** The feature cycles of a team: the answer of GET /cycles. */
export function cyclesOf(input: CyclesInput): CyclesAnswer {
  const features = featuresOf(input)
  const live = features.filter(feature => feature.cycle.liveAt !== null)
  const starts = features.flatMap(f => (f.cycle.startedAt === null ? [] : [f.cycle.startedAt]))
  const weeks =
    starts.length === 0 ? 1 : Math.max(1, Math.ceil(days(Math.min(...starts), input.now) / 7))
  const metrics = deliveryMetrics(
    features.map(feature => feature.cycle),
    weeks,
  )
  const rolled = features.filter(feature => feature.cycle.firstStepAt !== null)
  const coverage = haltCoverage(live.map(feature => feature.history))
  const silent = (FlagSourceKind.values as FlagSourceKind[]).filter(
    kind => !kind.halts && live.some(feature => feature.history.source === kind),
  )
  const now = nowOf(features)
  const newest = [...live].sort(
    (a, b) => (b.cycle.liveAt as number) - (a.cycle.liveAt as number) || (a.flag < b.flag ? -1 : 1),
  )
  return {
    team: input.team,
    weeks,
    features: features.length,
    metrics: {
      ...metrics,
      rollouts: rolled.length,
      halted: rolled.filter(f => f.cycle.signals.halts + f.cycle.signals.kills > 0).length,
    },
    coverage: { ...coverage, silent: silent.map(kind => kind.value) },
    current: now ? currentOf(now, live, input) : null,
    check: backtest(
      live.map(feature => feature.past),
      input.options,
    ),
    cycles: newest.slice(0, SHOWN).map(rowOf),
  }
}
