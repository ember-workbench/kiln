// LaunchDarkly: Kiln polls the flags of one project and makes the events from the changes
// (`SnapshotHistory`). The audit log has the times of the changes, but not a usable state: the
// list entries have no flag, and the `currentVersion` of an entry has no schema
// (https://launchdarkly.com/docs/api/audit-log/get-audit-log-entry). So the source has no history
// from the start of a flag.
// The flags: GET /api/v2/flags/{projectKey} with `env`, `summary=0`, `limit` and `offset`
// (https://launchdarkly.com/docs/api/feature-flags/get-feature-flags). The fields are those of the
// `FeatureFlags`, `FeatureFlag` and `FeatureFlagConfig` schemas of the OpenAPI spec
// (https://app.launchdarkly.com/api/v2/openapi.json).
import { defineCodec, parseWith } from '@millwork-ts/core'
import {
  UnreadableAnswer,
  bool,
  defineValue,
  list,
  num,
  one,
  orMissing,
  readValue,
  text,
  type Field,
  type Read,
  type ValueClass,
} from '@kiln/github'
import { snapshotSource, type PolledSource } from './polled.ts'
import type { Exposures, SnapshotHistory } from './snapshots.ts'
import { FlagSourceKind } from './source.ts'

interface WeightedVariation {
  variation: number
  /** 0 to 100000: thousandths of a percent ("Percentage rollouts" in the API docs). */
  weight: number
}

interface Rollout {
  variations: WeightedVariation[]
}

interface Fallthrough {
  variation?: number
  rollout?: Rollout
}

/** The part of a `FeatureFlagConfig` that sets the exposure. */
interface FlagConfig {
  on: boolean
  fallthrough?: Fallthrough
  /** Optional in the spec. With none, the flag serves no variation when it is off. */
  offVariation?: number
}

interface Flag {
  key: string
  environments?: Record<string, FlagConfig>
}

interface FlagsPage {
  items: Flag[]
  totalCount?: number
}

/** A field with a codec of its own. Only the type checker reads `T`. */
const custom = <T>(codec: unknown): Field<T> => ({
  codec: codec as Field<T>['codec'],
  optional: false,
})

const WeightedVariationValue = defineValue<WeightedVariation>('launchdarkly-weighted-variation', {
  variation: num(),
  weight: num(),
})

const RolloutValue = defineValue<Rollout>('launchdarkly-rollout', {
  variations: list(one(WeightedVariationValue)),
})

const FallthroughValue = defineValue<Fallthrough>('launchdarkly-fallthrough', {
  variation: orMissing(num()),
  rollout: orMissing(one(RolloutValue)),
})

const FlagConfigValue = defineValue<FlagConfig>('launchdarkly-flag-config', {
  on: bool(),
  fallthrough: orMissing(one(FallthroughValue)),
  offVariation: orMissing(num()),
})

/** The environments of a flag, keyed by environment key. Each environment is strict. */
const ENVIRONMENTS = defineCodec<Record<string, unknown>, Record<string, unknown>>({
  name: 'environments',
  isValue: (raw): raw is Record<string, unknown> => typeof raw === 'object' && raw !== null,
  parse(raw) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
      throw new TypeError('not an object')
    const out: Record<string, unknown> = {}
    for (const [name, config] of Object.entries(raw)) {
      try {
        out[name] = parseWith(FlagConfigValue.codec, config as never)
      } catch (error) {
        throw new TypeError(`${name}: ${error instanceof Error ? error.message : String(error)}`, {
          cause: error,
        })
      }
    }
    return out
  },
  format: raw => raw,
})

const FlagValue = defineValue<Flag>('launchdarkly-flag', {
  key: text(),
  environments: orMissing(custom(ENVIRONMENTS)),
})

const PageValue: ValueClass<FlagsPage> = defineValue<FlagsPage>('launchdarkly-flags', {
  items: list(one(FlagValue)),
  totalCount: orMissing(num()),
})

/** Reads one page of GET /api/v2/flags as a Millwork value, or throws with the bad field. */
function readFlagsPage(raw: unknown): Read<FlagsPage> {
  try {
    return readValue(PageValue, raw).value
  } catch (error) {
    if (error instanceof UnreadableAnswer)
      throw new Error(`Kiln cannot read the answer of LaunchDarkly: ${error.reason}.`, {
        cause: error,
      })
    throw error
  }
}

const FULL_WEIGHT = 100_000
const PAGE_SIZE = 20

/**
 * The share of all users that get the flag: the default rule (`fallthrough`) only. Rules and
 * individual targets name users, segments or groups, so they do not count.
 */
function exposureOf(config: Read<FlagConfig> | undefined): number {
  if (!config?.on) return 0
  const { fallthrough, offVariation } = config
  if (fallthrough?.rollout) {
    const on = fallthrough.rollout.variations.filter(v => v.variation !== offVariation)
    return Math.min(1, on.reduce((sum, v) => sum + v.weight, 0) / FULL_WEIGHT)
  }
  return fallthrough?.variation !== undefined && fallthrough.variation !== offVariation ? 1 : 0
}

/** The options, from the Till keys of `flagManifest` (see `configuredSources`). */
export interface LaunchDarklyOptions {
  /**
   * KILN_LAUNCHDARKLY_TOKEN: an access token of the REST API. LaunchDarkly takes it in
   * `Authorization` with no scheme.
   */
  token: string
  /** KILN_LAUNCHDARKLY_PROJECT: the key of the project. */
  project: string
  /** KILN_FLAGS_ENVIRONMENT: the environment that users see. The default is `production`. */
  environment?: string
  /**
   * No KILN_* key: `https://app.launchdarkly.com`, or `https://app.launchdarkly.us` for the
   * federal instance.
   */
  baseUrl?: string
  fetch?: typeof fetch
}

/** The URL of one page of the flags of the project. */
function flagsUrl(options: LaunchDarklyOptions, environment: string, offset: number): URL {
  const url = new URL(
    `/api/v2/flags/${encodeURIComponent(options.project)}`,
    options.baseUrl ?? 'https://app.launchdarkly.com',
  )
  url.search = new URLSearchParams({
    env: environment,
    summary: '0',
    limit: String(PAGE_SIZE),
    offset: String(offset),
  }).toString()
  return url
}

/** The exposure of each flag of the project in the environment, from all pages of the list. */
export async function launchdarklyExposures(options: LaunchDarklyOptions): Promise<Exposures> {
  const get = options.fetch ?? fetch
  const environment = options.environment ?? 'production'
  const exposures = new Map<string, number>()
  for (let offset = 0; ;) {
    const response = await get(flagsUrl(options, environment, offset), {
      headers: { authorization: options.token, accept: 'application/json' },
    })
    if (!response.ok) throw new Error(`LaunchDarkly answered ${response.status}`)
    const page = readFlagsPage(await response.json())
    for (const flag of page.items) {
      exposures.set(flag.key, exposureOf(flag.environments?.[environment]))
    }
    offset += page.items.length
    if (!page.items.length || offset >= (page.totalCount ?? Infinity)) return exposures
  }
}

export interface LaunchDarklySourceOptions extends LaunchDarklyOptions {
  now?: () => number
  /** The saved state of an earlier run. */
  history?: SnapshotHistory
}

/** The list leaves out archived flags, so an archived or deleted flag gets a Removed event. */
export function launchdarklySource(options: LaunchDarklySourceOptions): PolledSource {
  return snapshotSource({
    kind: FlagSourceKind.LaunchDarkly,
    read: () => launchdarklyExposures(options),
    now: options.now,
    history: options.history,
  })
}
