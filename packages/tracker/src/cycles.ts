// The cycle of a feature (Kiln Tracker PRD FR-32) and the delivery metrics of a team (FR-36).
// A feature is one Benchdog flag and the issues that carry its key (DEC-14). Its cycle comes
// from three sources: the changes of state of its issues, the merges on GitHub, and the audit
// log of Benchdog. All times are calendar time (DEC-8).
import { CycleEventKind, CycleStage, StateCategory } from './enums.ts'
import { percentilesOf, type Percentiles } from './simulate.ts'

const DAY = 86_400_000

/** One event of a cycle. The time is in milliseconds. A step has the exposure after it. */
export interface CycleEvent {
  kind: CycleEventKind
  at: number
  issue?: string
  /** The share of the actors in production that get the feature, from 0 to 1. */
  exposure?: number
}

/**
 * The fields of a Benchdog flag that set its exposure (benchdog `packages/core/src/types.ts`).
 * Kiln reads the flag in the `before` and `after` of an audit entry.
 */
export interface FlagState {
  enabled?: boolean
  offVariation?: string
  gates?: { boolean?: boolean; percentageOfActors?: number; [gate: string]: unknown }
  fallthrough?: { variation: string } | { rollout: { variation: string; weight: number }[] }
  [field: string]: unknown
}

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/** The share of the fallthrough of a flag that is not the off variation. */
function servedShare(serve: FlagState['fallthrough'], off: string): number {
  if (!serve) return 0
  if ('variation' in serve) return serve.variation === off ? 0 : 1
  if (!('rollout' in serve)) return 0
  const total = serve.rollout.reduce((sum, part) => sum + part.weight, 0)
  const on = serve.rollout.reduce(
    (sum, part) => sum + (part.variation === off ? 0 : part.weight),
    0,
  )
  return total > 0 ? on / total : 0
}

/**
 * The share of the actors that get the feature. A flag that is off gives 0, and an open boolean
 * gate gives 1. Else the larger of the percentage-of-actors gate and the share of the fallthrough
 * that is not the off variation. Named actors and groups do not count: they are few, and they
 * are often the owners.
 */
export function exposureOf(flag: FlagState | null | undefined): number {
  if (!flag || flag.enabled === false) return 0
  if (flag.gates?.boolean === true) return 1
  const gate = (flag.gates?.percentageOfActors ?? 0) / 100
  return clamp(Math.max(gate, servedShare(flag.fallthrough, flag.offVariation ?? 'off')))
}

/** The fields of a Benchdog audit entry that Kiln reads (benchdog `packages/core/src/audit.ts`). */
export interface AuditEntryLike {
  action: string
  at: string
  environment: string
  flag?: string
  before?: object | null
  after?: object | null
}

const flagOf = (state: object | null | undefined) => (state ?? null) as FlagState | null

/** The actions of Benchdog that can change the exposure of a flag. */
const STEP_ACTIONS = new Set([
  'flag.create',
  'flag.update',
  'flag.promote',
  'schedule.apply',
  'rollout.step',
])

/**
 * The cycle event of one Benchdog audit entry, or null. A change of a flag is a step when it
 * changes the exposure in production. `rollout.halted` and `rollout.completed` come with WI-17.
 */
export function cycleEventOfAudit(
  entry: AuditEntryLike,
  environment = 'production',
): CycleEvent | null {
  if (entry.environment !== environment || !entry.flag) return null
  const at = Date.parse(entry.at)
  const after = exposureOf(flagOf(entry.after))
  switch (entry.action) {
    case 'rollout.halted':
      return { kind: CycleEventKind.Halted, at, exposure: after }
    case 'flag.kill':
      return { kind: CycleEventKind.Killed, at, exposure: 0 }
    case 'rollout.completed':
      return { kind: CycleEventKind.Completed, at }
    case 'flag.delete':
      return { kind: CycleEventKind.Removed, at }
  }
  return STEP_ACTIONS.has(entry.action) ? stepOf(entry, at, after) : null
}

/** A step of a change that changes the exposure, or null. */
const stepOf = (entry: AuditEntryLike, at: number, exposure: number): CycleEvent | null =>
  exposure === exposureOf(flagOf(entry.before)) ? null : { kind: CycleEventKind.Step, at, exposure }

/** A change of state of an issue (FR-11): the new state category and its time. */
export interface StateChange {
  issue: string
  to: StateCategory
  at: number
}

/** The cycle event of a change of state, or null. A merge moves an issue to Done (FR-15). */
export function cycleEventOfState(change: StateChange): CycleEvent | null {
  const kind =
    change.to === StateCategory.Started
      ? CycleEventKind.Started
      : change.to === StateCategory.Review
        ? CycleEventKind.Review
        : change.to === StateCategory.Done
          ? CycleEventKind.Merged
          : null
  return kind ? { kind, at: change.at, issue: change.issue } : null
}

/** The days of each stage that is over, or null. */
export interface StageDays {
  build: number | null
  wait: number | null
  rollout: number | null
  bake: number | null
  cleanup: number | null
}

/** What the rollout of a feature did: the signals that a later prediction uses (FR-33). */
export interface RolloutSignals {
  /** Each rise of the exposure. */
  steps: number
  /** Each halt of a guard. */
  halts: number
  /** Each use of the kill switch. */
  kills: number
  /** Each merge after the first step. */
  fixes: number
  /** The days from each halt or kill to the next step over 0. */
  restore: number[]
}

export interface FeatureCycle {
  stage: CycleStage
  /** The start of the stage, or null when the feature is Planned. */
  stageAt: number | null
  startedAt: number | null
  reviewAt: number | null
  /** The last merge before the first step. */
  mergedAt: number | null
  firstStepAt: number | null
  /** The last time the flag reached 100% before Live. */
  fullAt: number | null
  liveAt: number | null
  removedAt: number | null
  days: StageDays
  /** The days from the merge to Live (FR-20). */
  ship: number | null
  signals: RolloutSignals
}

export interface CycleOptions {
  /** The issues of the feature. Without it, the issues of the events. */
  issues?: readonly string[]
}

const days = (from: number | null, to: number | null) =>
  from === null || to === null ? null : Math.max(0, (to - from) / DAY)

/** What the events of a feature gave so far. */
interface Progress {
  startedAt: number | null
  reviewAt: number | null
  mergedAt: number | null
  firstStepAt: number | null
  fullAt: number | null
  liveAt: number | null
  removedAt: number | null
  exposure: number
  /** The time of the last halt or kill with no step after it. */
  stoppedAt: number | null
  mergedIssues: Set<string>
  signals: RolloutSignals
}

/** A halt or a kill. It sends the feature back to Rollout before Live. */
function stop(progress: Progress, at: number): void {
  progress.stoppedAt = at
  progress.exposure = 0
  if (progress.liveAt === null) progress.fullAt = null
}

function merge(progress: Progress, { at, issue }: CycleEvent): void {
  progress.startedAt ??= at
  if (issue) progress.mergedIssues.add(issue)
  if (progress.firstStepAt === null || progress.mergedAt === null) progress.mergedAt = at
  else progress.signals.fixes += 1
}

/** Keeps the last time that the flag reached 100%. */
function trackFull(progress: Progress, next: number, at: number): void {
  if (next >= 1 && progress.exposure < 1) progress.fullAt = at
  if (next < 1) progress.fullAt = null
}

function step(progress: Progress, { at, exposure }: CycleEvent): void {
  const next = clamp(exposure ?? 0)
  if (next > progress.exposure) progress.signals.steps += 1
  if (next > 0) progress.firstStepAt ??= at
  if (next > 0 && progress.stoppedAt !== null) {
    progress.signals.restore.push((at - progress.stoppedAt) / DAY)
    progress.stoppedAt = null
  }
  if (progress.liveAt === null) trackFull(progress, next, at)
  progress.exposure = next
}

/** What each kind of event does. A Map: an object has names of its own, such as `constructor`. */
const APPLY = new Map<CycleEventKind, (progress: Progress, event: CycleEvent) => void>([
  [CycleEventKind.Started, (progress, { at }) => void (progress.startedAt ??= at)],
  [
    CycleEventKind.Review,
    (progress, { at }) => {
      progress.startedAt ??= at
      progress.reviewAt ??= at
    },
  ],
  [CycleEventKind.Merged, merge],
  [CycleEventKind.Step, step],
  [
    CycleEventKind.Halted,
    (progress, { at }) => {
      progress.signals.halts += 1
      stop(progress, at)
    },
  ],
  [
    CycleEventKind.Killed,
    (progress, { at }) => {
      progress.signals.kills += 1
      stop(progress, at)
    },
  ],
  [
    CycleEventKind.Completed,
    (progress, { at }) => {
      if (progress.liveAt !== null) return
      progress.fullAt ??= at
      progress.liveAt = at
    },
  ],
  [CycleEventKind.Removed, (progress, { at }) => void (progress.removedAt ??= at)],
])

/** The events in the order of time. */
function progressOf(sorted: readonly CycleEvent[]): Progress {
  const progress: Progress = {
    startedAt: null,
    reviewAt: null,
    mergedAt: null,
    firstStepAt: null,
    fullAt: null,
    liveAt: null,
    removedAt: null,
    exposure: 0,
    stoppedAt: null,
    mergedIssues: new Set(),
    signals: { steps: 0, halts: 0, kills: 0, fixes: 0, restore: [] },
  }
  for (const event of sorted) APPLY.get(event.kind)?.(progress, event)
  return progress
}

/** The stage of a feature, and its start. The last stage that the feature reached wins. */
function stageOf(progress: Progress, allMerged: boolean): [CycleStage, number | null] {
  const reached: [CycleStage, number | null][] = [
    [CycleStage.Removed, progress.removedAt],
    [CycleStage.Live, progress.liveAt],
    [CycleStage.Bake, progress.fullAt],
    [CycleStage.Rollout, progress.firstStepAt],
    [CycleStage.Wait, allMerged ? progress.mergedAt : null],
    [CycleStage.Build, progress.startedAt],
  ]
  return reached.find(([, at]) => at !== null) ?? [CycleStage.Planned, null]
}

/** The days of each stage that the feature has left. */
function stageDays(stage: CycleStage, progress: Progress): StageDays {
  const { startedAt, mergedAt, firstStepAt, fullAt, liveAt, removedAt } = progress
  const ifPast = (other: CycleStage, from: number | null, to: number | null) =>
    stage.order > other.order ? days(from, to) : null
  return {
    build: ifPast(CycleStage.Build, startedAt, mergedAt),
    wait: ifPast(CycleStage.Wait, mergedAt, firstStepAt ?? fullAt ?? liveAt),
    rollout: ifPast(CycleStage.Rollout, firstStepAt ?? fullAt, fullAt),
    bake: ifPast(CycleStage.Bake, fullAt, liveAt),
    cleanup: ifPast(CycleStage.Live, liveAt, removedAt),
  }
}

/**
 * The cycle of one feature from its events (FR-32). The feature stays in Build until each of
 * its issues has merged. A halt, a kill or a fall under 100% sends it back to Rollout, so the
 * bake always counts from the last time the flag reached 100%.
 */
export function featureCycle(
  events: readonly CycleEvent[],
  options: CycleOptions = {},
): FeatureCycle {
  const sorted = [...events].sort((a, b) => a.at - b.at)
  const issues = new Set(
    options.issues ?? sorted.flatMap(event => (event.issue ? [event.issue] : [])),
  )
  const progress = progressOf(sorted)
  const allMerged = [...issues].every(issue => progress.mergedIssues.has(issue))
  const [stage, stageAt] = stageOf(progress, allMerged)
  return {
    stage,
    stageAt,
    startedAt: progress.startedAt,
    reviewAt: progress.reviewAt,
    mergedAt: progress.mergedAt,
    firstStepAt: progress.firstStepAt,
    fullAt: progress.fullAt,
    liveAt: progress.liveAt,
    removedAt: progress.removedAt,
    days: stageDays(stage, progress),
    ship: days(progress.mergedAt, progress.liveAt),
    signals: progress.signals,
  }
}

/** The four delivery metrics of a team (FR-36), from the Benchdog events of its features. */
export interface DeliveryMetrics {
  /** The features that went Live. */
  live: number
  /** Live features each week: how often the team ships. */
  perWeek: number
  /** The days from the merge to Live: the lead time of a change. */
  ship: Percentiles | null
  /** The share of the rollouts with a halt or a kill: the rate of failed changes. */
  haltRate: number
  /** The days from a halt or a kill to the next step: the time to restore. */
  restore: Percentiles | null
}

const percentilesOrNull = (values: number[]) =>
  values.length === 0 ? null : percentilesOf([...values].sort((a, b) => a - b))

/** The delivery metrics of the cycles of a team over a window of `weeks` weeks (FR-36). */
export function deliveryMetrics(cycles: readonly FeatureCycle[], weeks: number): DeliveryMetrics {
  const live = cycles.filter(cycle => cycle.liveAt !== null)
  const rolled = cycles.filter(cycle => cycle.firstStepAt !== null)
  const failed = rolled.filter(cycle => cycle.signals.halts + cycle.signals.kills > 0)
  return {
    live: live.length,
    perWeek: weeks > 0 ? live.length / weeks : 0,
    ship: percentilesOrNull(live.flatMap(cycle => (cycle.ship === null ? [] : [cycle.ship]))),
    haltRate: rolled.length === 0 ? 0 : failed.length / rolled.length,
    restore: percentilesOrNull(cycles.flatMap(cycle => cycle.signals.restore)),
  }
}
