// A source that Kiln polls: each poll records the exposures, and the histories add the bake.
import { SnapshotHistory, type Exposures } from './snapshots.ts'
import { withBake, type FlagHistory, type FlagSource, type FlagSourceKind } from './source.ts'

export interface PolledSource extends FlagSource {
  /** Reads the flags now and records the changes. The server calls it on a timer. */
  poll(): Promise<void>
  /** The state to save between runs of the server. */
  readonly history: SnapshotHistory
}

export interface SnapshotSourceOptions {
  kind: FlagSourceKind
  read: () => Promise<Exposures>
  now?: () => number
  /** The saved state of an earlier run. */
  history?: SnapshotHistory
}

export function snapshotSource(options: SnapshotSourceOptions): PolledSource {
  const now = options.now ?? Date.now
  const history = options.history ?? new SnapshotHistory(options.kind)
  return {
    kind: options.kind,
    history,
    async poll() {
      history.record(now(), await options.read())
    },
    async histories(): Promise<FlagHistory[]> {
      const at = now()
      return history
        .histories()
        .map(flag => ({ ...flag, events: withBake(flag.events, { now: at }) }))
    },
  }
}
