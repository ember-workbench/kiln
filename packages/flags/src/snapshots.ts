// The history of a source that keeps no history of its own, such as Waffle. Kiln reads the
// exposure of each flag at each poll, and makes the events from the changes.
import { CycleEventKind, type CycleEvent } from '@kiln/tracker'
import { FlagSourceKind, type FlagHistory } from './source.ts'

/** The exposure of each flag at one time, from 0 to 1. */
export type Exposures = ReadonlyMap<string, number>

interface FlagState {
  exposure: number | null
  events: { kind: string; at: number; exposure?: number }[]
}

/** The saved state of a `SnapshotHistory`: plain JSON. */
export interface SnapshotHistoryJSON {
  source: string
  flags: Record<string, FlagState>
}

/** The event of one change: a step, or a kill for a fall to 0. A new flag at 0 has no event. */
function changeOf(
  before: number | null,
  after: number,
  at: number,
): FlagState['events'][number] | null {
  if (before === after || (after === 0 && !before)) return null
  return after === 0 ? { kind: 'killed', at, exposure: 0 } : { kind: 'step', at, exposure: after }
}

export class SnapshotHistory {
  readonly kind: FlagSourceKind
  private readonly flags: Map<string, FlagState>

  constructor(kind: FlagSourceKind, flags: Map<string, FlagState> = new Map()) {
    this.kind = kind
    this.flags = flags
  }

  static fromJSON(json: SnapshotHistoryJSON): SnapshotHistory {
    const kind = FlagSourceKind.valueFor(json.source)
    if (!kind) throw new Error(`Unknown flag source: ${json.source}`)
    return new SnapshotHistory(kind, new Map(Object.entries(json.flags)))
  }

  toJSON(): SnapshotHistoryJSON {
    return { source: this.kind.value, flags: Object.fromEntries(this.flags) }
  }

  /** Adds the changes since the last snapshot. A flag that is gone is removed. */
  record(at: number, exposures: Exposures): void {
    for (const [key, exposure] of exposures) {
      const flag = this.flags.get(key) ?? { exposure: null, events: [] }
      this.flags.set(key, flag)
      const event = changeOf(flag.exposure, exposure, at)
      flag.exposure = exposure
      if (event) flag.events.push(event)
    }
    for (const [key, flag] of this.flags) {
      if (exposures.has(key) || flag.exposure === null) continue
      flag.exposure = null
      flag.events.push({ kind: 'removed', at })
    }
  }

  histories(): FlagHistory[] {
    return [...this.flags].map(([key, flag]) => ({
      key,
      source: this.kind,
      fromStart: false,
      events: flag.events.map((event): CycleEvent => ({
        ...event,
        kind: CycleEventKind.valueFor(event.kind)!,
      })),
    }))
  }
}
