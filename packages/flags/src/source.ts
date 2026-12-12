// The flag sources of Kiln: one port, so Insights and the forecasts read the cycle of a feature
// from any flag provider. Benchdog gives the most: its audit log has halts, and Kiln can control
// its rollouts. A read-only provider gives the steps. With no provider, the deployments of
// GitHub give the Live time.
import { Enum } from '@real-enums/core'
import { CycleEventKind, type CycleEvent } from '@kiln/tracker'

/** What Kiln can do with a flag source. */
export class FlagSourceLevel extends Enum {
  readonly word: string

  constructor(value: string, word: string) {
    super(value)
    this.word = word
  }

  /** No flags: Live is the first good production deployment after the merge. */
  static Deployments = FlagSourceLevel.of('deployments', 'No flag provider')
  /** Kiln reads the flags and their changes. Operate links to the provider. */
  static ReadOnly = FlagSourceLevel.of('read-only', 'Read only')
  /** Kiln reads the flags, and Operate can step, halt and start a rollout again. */
  static Control = FlagSourceLevel.of('control', 'Control')
}

/** A flag provider that Kiln reads. The word is the name that Operate and Insights show. */
export class FlagSourceKind extends Enum {
  readonly word: string
  readonly level: FlagSourceLevel
  /** True when the source tells Kiln about the halts of a guard. */
  readonly halts: boolean

  constructor(value: string, word: string, level: FlagSourceLevel, halts: boolean) {
    super(value)
    this.word = word
    this.level = level
    this.halts = halts
  }

  static Benchdog = FlagSourceKind.of('benchdog', 'Benchdog', FlagSourceLevel.Control, true)
  static Waffle = FlagSourceKind.of('waffle', 'Waffle', FlagSourceLevel.ReadOnly, false)
  static LaunchDarkly = FlagSourceKind.of(
    'launchdarkly',
    'LaunchDarkly',
    FlagSourceLevel.ReadOnly,
    false,
  )
  static Unleash = FlagSourceKind.of('unleash', 'Unleash', FlagSourceLevel.ReadOnly, false)
  static GrowthBook = FlagSourceKind.of('growthbook', 'GrowthBook', FlagSourceLevel.ReadOnly, false)
  static Statsig = FlagSourceKind.of('statsig', 'Statsig', FlagSourceLevel.ReadOnly, false)
  static VercelFlags = FlagSourceKind.of(
    'vercel-flags',
    'Vercel Flags',
    FlagSourceLevel.ReadOnly,
    false,
  )
  static Deployments = FlagSourceKind.of(
    'deployments',
    'GitHub deployments',
    FlagSourceLevel.Deployments,
    false,
  )
}

/**
 * The flag events of one feature in production: steps, halts, kills, Completed and the removal.
 * The tracker adds the starts, the reviews and the merges, and `featureCycle` makes the cycle.
 */
export interface FlagHistory {
  /** The key of the flag at its source. */
  key: string
  source: FlagSourceKind
  events: CycleEvent[]
  /** True when the events go back to the creation of the flag. A polled source starts later. */
  fromStart: boolean
}

/** One flag provider. */
export interface FlagSource {
  readonly kind: FlagSourceKind
  /** The history of each flag in production. */
  histories(): Promise<FlagHistory[]>
}

const HOUR = 3_600_000

export interface BakeOptions {
  /** The time now, in milliseconds. */
  now: number
  /** The hold at 100% before Live. Benchdog uses 24 hours (Kiln Tracker DEC-4). */
  bakeMs?: number
}

/** The time that the flag reached 100% and stayed there, or null after a fall, halt or kill. */
function heldFullSince(event: CycleEvent, fullAt: number | null): number | null {
  if (event.kind === CycleEventKind.Halted || event.kind === CycleEventKind.Killed) return null
  if (event.kind !== CycleEventKind.Step) return fullAt
  return (event.exposure ?? 0) >= 1 ? (fullAt ?? event.at) : null
}

/**
 * The events with a Completed event when the flag held 100% for the bake with no halt, no kill
 * and no fall. Only Benchdog writes `rollout.completed`, so Kiln adds it for the other sources.
 */
export function withBake(events: readonly CycleEvent[], options: BakeOptions): CycleEvent[] {
  const bakeMs = options.bakeMs ?? 24 * HOUR
  const sorted = [...events].sort((a, b) => a.at - b.at)
  if (sorted.some(event => event.kind === CycleEventKind.Completed)) return sorted
  let fullAt: number | null = null
  for (const event of sorted) {
    if (fullAt !== null && event.at - fullAt >= bakeMs) break
    fullAt = heldFullSince(event, fullAt)
  }
  if (fullAt === null || options.now - fullAt < bakeMs) return sorted
  const done: CycleEvent = { kind: CycleEventKind.Completed, at: fullAt + bakeMs }
  return [...sorted, done].sort((a, b) => a.at - b.at)
}

/** How many features have a source that reports halts. Insights shows it next to the halt rate. */
export function haltCoverage(histories: readonly FlagHistory[]) {
  return {
    features: histories.length,
    withHalts: histories.filter(history => history.source.halts).length,
  }
}
