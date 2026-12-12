// The polled flag sources of the server (Kiln Tracker WI-6). Waffle, LaunchDarkly, Statsig and
// GrowthBook keep no history that Kiln can read, so a cron job polls them, and Postgres keeps
// the `SnapshotHistory` of each one between the runs of the server.
import {
  FlagSourceKind,
  growthbookSource,
  launchdarklySource,
  statsigSource,
  waffleHttp,
  wafflePostgres,
  waffleSource,
  type FlagEnv,
  type PolledSource,
  type SnapshotHistory,
} from '@kiln/flags'

export interface SourceDeps {
  flagEnv: FlagEnv
  fetch: typeof globalThis.fetch
  now: () => number
  /** A read-only query on the database of the Django app (KILN_WAFFLE_DATABASE_URL). */
  waffleQuery?: (sql: string) => Promise<unknown[]>
}

type Make = (deps: SourceDeps, history: SnapshotHistory) => PolledSource

/** The `!`: `configuredSources` gives a kind only when each of its keys is set. */
const POLLED = new Map<FlagSourceKind, Make>([
  [
    FlagSourceKind.Waffle,
    ({ flagEnv: env, fetch, now, waffleQuery }, history) => {
      const read = env.KILN_WAFFLE_DATABASE_URL
        ? wafflePostgres({
            query:
              waffleQuery ??
              (() => Promise.reject(new Error('The server has no query for the Waffle database'))),
          })
        : waffleHttp({ url: env.KILN_WAFFLE_URL!, token: env.KILN_WAFFLE_TOKEN!, fetch })
      return waffleSource({ read, now, history })
    },
  ],
  [
    FlagSourceKind.LaunchDarkly,
    ({ flagEnv: env, fetch, now }, history) =>
      launchdarklySource({
        token: env.KILN_LAUNCHDARKLY_TOKEN!,
        project: env.KILN_LAUNCHDARKLY_PROJECT!,
        environment: env.KILN_FLAGS_ENVIRONMENT,
        fetch,
        now,
        history,
      }),
  ],
  [
    FlagSourceKind.Statsig,
    ({ flagEnv: env, fetch, now }, history) =>
      statsigSource({
        token: env.KILN_STATSIG_TOKEN!,
        environment: env.KILN_FLAGS_ENVIRONMENT,
        fetch,
        now,
        history,
      }),
  ],
  [
    FlagSourceKind.GrowthBook,
    ({ flagEnv: env, fetch, now }, history) =>
      growthbookSource({
        url: env.KILN_GROWTHBOOK_URL,
        token: env.KILN_GROWTHBOOK_TOKEN!,
        environment: env.KILN_FLAGS_ENVIRONMENT,
        fetch,
        now,
        history,
      }),
  ],
])

/** True when the server polls this kind of source. */
export const isPolled = (kind: FlagSourceKind) => POLLED.has(kind)

/** The polled source of this kind, on a saved history. */
export function polledSource(
  kind: FlagSourceKind,
  deps: SourceDeps,
  history: SnapshotHistory,
): PolledSource {
  const make = POLLED.get(kind)
  if (!make) throw new Error(`Kiln does not poll ${kind.word}`)
  return make(deps, history)
}
