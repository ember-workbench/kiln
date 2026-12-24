// Unleash: the event log of the Admin API keeps each change of a flag from its creation. Kiln
// replays the events of one environment and gets the exposure after each change. So the history
// starts at the creation of the flag (`fromStart`).
// The search: GET /api/admin/search/events (https://docs.getunleash.io/api/search-events).
// The event types and their `data` and `preData`: https://docs.getunleash.io/concepts/events.
// The fields of a strategy: `featureStrategySchema` in the OpenAPI spec of Unleash
// (https://github.com/Unleash/unleash/blob/main/src/lib/openapi/spec/feature-strategy-schema.ts).
//
// shortcut: the replay sees only the events below, so it can drift. An import
// (`feature-import`, `features-imported`) changes strategies with no `feature-strategy-*` event.
// A release plan of Unleash Enterprise does the same. A revived flag (`feature-revived`) gets no
// new step. To correct a drift, compare the last state with the feature endpoint
// GET /api/admin/projects/{projectId}/features/{featureName}.
import { defineCodec, parseWith } from '@millwork-ts/core'
import {
  UnreadableAnswer,
  bool,
  defineValue,
  list,
  num,
  one,
  orMissing,
  orNullOrMissing,
  readValue,
  text,
  type Field,
  type Read,
} from '@kiln/github'
import { CycleEventKind, type CycleEvent } from '@kiln/tracker'
import { FlagSourceKind, withBake, type FlagHistory, type FlagSource } from './source.ts'

/** A strategy of a flag in one environment (`featureStrategySchema`). */
export interface UnleashStrategy {
  id?: string
  name: string
  disabled?: boolean | null
  parameters?: Record<string, string>
  constraints?: unknown[]
  segments?: number[]
}

/** An event of the log (`eventSchema`). Only the fields that Kiln reads. */
interface UnleashEvent {
  id: number
  type: string
  createdAt: string
  featureName?: string | null
  environment?: string | null
  data?: UnleashStrategy | null
  preData?: UnleashStrategy | null
}

/** One page of the search. */
interface UnleashEventsPage {
  events: UnleashEvent[]
  total: number
}

/* The Millwork values of the answers ------------------------------------------------------- */

/** A field with a codec of its own. Only the type checker reads `T`. */
const custom = <T>(codec: unknown): Field<T> => ({
  codec: codec as Field<T>['codec'],
  optional: false,
})

const isObject = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw)

/** The parameters of a strategy: each value is a string (`featureStrategySchema`). */
const PARAMETERS = defineCodec<Record<string, unknown>, Record<string, string>>({
  name: 'parameters',
  isValue: (raw): raw is Record<string, string> => isObject(raw),
  parse(raw) {
    if (!isObject(raw)) throw new TypeError('not an object')
    for (const [name, item] of Object.entries(raw))
      if (typeof item !== 'string') throw new TypeError(`${name}: not a string`)
    return raw as Record<string, string>
  },
  format: raw => raw,
})

/** The constraints of a strategy: the source reads only their number. */
const ANY_LIST = defineCodec<unknown[], unknown[]>({
  name: 'list',
  isValue: (raw): raw is unknown[] => Array.isArray(raw),
  parse(raw) {
    if (!Array.isArray(raw)) throw new TypeError('not a list')
    return raw
  },
  format: raw => raw,
})

const StrategyValue = defineValue<UnleashStrategy>('unleash-strategy', {
  id: orMissing(text()),
  name: text(),
  disabled: orNullOrMissing(bool()),
  parameters: orMissing(custom(PARAMETERS)),
  constraints: orMissing(custom(ANY_LIST)),
  segments: orMissing(list(num())),
})

const EventValue = defineValue<UnleashEvent>('unleash-event', {
  id: num(),
  type: text(),
  createdAt: text(),
  featureName: orNullOrMissing(text()),
  environment: orNullOrMissing(text()),
  data: orNullOrMissing(one(StrategyValue)),
  preData: orNullOrMissing(one(StrategyValue)),
})

/**
 * An event. Only a `feature-strategy-*` event has a strategy in `data` and `preData`. Another
 * event can have another object there (`feature-deleted` has the flag), so Kiln drops them.
 */
const EVENT = defineCodec<Record<string, unknown>, Read<UnleashEvent>>({
  name: 'event',
  isValue: (raw): raw is Read<UnleashEvent> => isObject(raw),
  parse(raw) {
    if (!isObject(raw)) throw new TypeError('not an object')
    const strategy = typeof raw.type === 'string' && raw.type.startsWith('feature-strategy-')
    const event = strategy ? raw : { ...raw, data: null, preData: null }
    return parseWith(EventValue.codec, event as never) as Read<UnleashEvent>
  },
  format: raw => raw as Record<string, unknown>,
})

const PageValue = defineValue<UnleashEventsPage>('unleash-events', {
  events: list(custom<Read<UnleashEvent>>(EVENT)),
  total: num(),
})

/** Reads one page of the search as a Millwork value, or throws with the bad field. */
function readPage(raw: unknown): Read<UnleashEventsPage> {
  try {
    return readValue(PageValue, raw).value
  } catch (error) {
    if (error instanceof UnreadableAnswer)
      throw new Error(`Kiln cannot read the answer of Unleash: ${error.reason}.`, { cause: error })
    throw error
  }
}

const TYPES = [
  'feature-environment-enabled',
  'feature-environment-disabled',
  'feature-strategy-add',
  'feature-strategy-update',
  'feature-strategy-remove',
  'feature-archived',
  'feature-deleted',
]

/** The share of all users that one strategy turns on. Named users, constraints and segments: 0. */
function shareOf(strategy: Read<UnleashStrategy>): number {
  if (strategy.constraints?.length || strategy.segments?.length) return 0
  if (strategy.name === 'default') return 1
  if (strategy.name !== 'flexibleRollout') return 0
  const share = Number(strategy.parameters?.rollout) / 100
  return Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0
}

/**
 * The share of all users that get the flag in one environment, from 0 to 1. An enabled flag with
 * no active strategy is on for all users, as in the SDK
 * (https://github.com/Unleash/unleash-node-sdk/blob/main/src/client.ts, `isEnabled`).
 * The Unleash server sends no disabled strategy to the SDK.
 * shortcut: the share is the largest share of one strategy. Rollouts with different `groupId`
 * values reach more users, so the result is a lower bound for them.
 */
export function unleashExposure(
  enabled: boolean,
  strategies: readonly Read<UnleashStrategy>[],
): number {
  if (!enabled) return 0
  const active = strategies.filter(strategy => !strategy.disabled)
  return active.length ? Math.max(...active.map(shareOf)) : 1
}

/** The options, from the Till keys of `flagManifest` (see `configuredSources`). */
export interface UnleashSourceOptions {
  /** KILN_UNLEASH_URL: the base URL of the Unleash server, for example `https://unleash.example.com`. */
  url: string
  /** KILN_UNLEASH_TOKEN: an admin token or a personal access token, for the `Authorization` header. */
  token: string
  /** KILN_FLAGS_ENVIRONMENT: the environment that users see. The default is `production`. */
  environment?: string
  /**
   * No KILN_* key: only the flags of this project.
   * shortcut: a flag that moved to the project loses the events from before the move.
   */
  project?: string
  fetch?: typeof fetch
  now?: () => number
}

const PAGE = 1000 // The largest `limit` of the search.

/** Reads each page of the search. The page order of Unleash does not matter: Kiln sorts by id. */
async function readEvents(options: UnleashSourceOptions): Promise<Read<UnleashEvent>[]> {
  const get = options.fetch ?? fetch
  const events = new Map<number, Read<UnleashEvent>>()
  for (let offset = 0; ;) {
    const url = new URL('api/admin/search/events', options.url.replace(/\/?$/, '/'))
    // The operator format `IS_ANY_OF:a,b`: `parseSearchOperatorValue` in
    // https://github.com/Unleash/unleash/blob/main/src/lib/features/feature-search/search-utils.ts
    url.searchParams.set('type', `IS_ANY_OF:${TYPES.join(',')}`)
    if (options.project) url.searchParams.set('project', `IS:${options.project}`)
    url.searchParams.set('offset', String(offset))
    url.searchParams.set('limit', String(PAGE))
    const response = await get(url, {
      headers: { authorization: options.token, accept: 'application/json' },
    })
    if (!response.ok) throw new Error(`Unleash answered ${response.status} to the event search`)
    const page = readPage(await response.json())
    for (const event of page.events) events.set(event.id, event)
    offset += page.events.length
    if (!page.events.length || offset >= page.total) break
  }
  return [...events.values()].sort((a, b) => a.id - b.id)
}

interface FlagState {
  enabled: boolean
  strategies: Map<string, Read<UnleashStrategy>>
  exposure: number
  events: CycleEvent[]
}

/** Applies one event of the environment to the state of the flag. */
function apply(flag: FlagState, event: Read<UnleashEvent>): void {
  const strategyKey = (strategy: Read<UnleashStrategy>) => strategy.id ?? strategy.name
  if (event.type.startsWith('feature-environment-')) {
    flag.enabled = event.type === 'feature-environment-enabled'
  }
  // An update has the old strategy in `preData` and the new one in `data`.
  if (event.preData && event.type !== 'feature-strategy-add') {
    flag.strategies.delete(strategyKey(event.preData))
  }
  if (event.data && event.type !== 'feature-strategy-remove') {
    flag.strategies.set(strategyKey(event.data), event.data)
  }
}

/** The removal of a flag. A flag with no event in the environment gets no history. */
function remove(flag: FlagState | undefined, at: number): void {
  // Archive, then delete: one removal.
  if (flag && flag.events.at(-1)?.kind !== CycleEventKind.Removed)
    flag.events.push({ kind: CycleEventKind.Removed, at })
}

/** Adds the change of the exposure that an event made, if any. */
function track(flag: FlagState, at: number): void {
  const exposure = unleashExposure(flag.enabled, [...flag.strategies.values()])
  if (exposure === flag.exposure) return
  // A fall to 0 is a kill, as in `SnapshotHistory`.
  const kind = exposure === 0 ? CycleEventKind.Killed : CycleEventKind.Step
  flag.events.push({ kind, at, exposure })
  flag.exposure = exposure
}

const isRemoval = ({ type }: Read<UnleashEvent>) =>
  type === 'feature-archived' || type === 'feature-deleted'

const newFlag = (): FlagState => ({
  enabled: false,
  strategies: new Map(),
  exposure: 0,
  events: [],
})

/** The cycle events of each flag in the environment, from the replay of the log. */
function replay(
  events: readonly Read<UnleashEvent>[],
  environment: string,
): Map<string, FlagState> {
  const flags = new Map<string, FlagState>()
  for (const event of events) {
    const key = event.featureName
    if (!key) continue
    const at = Date.parse(event.createdAt)
    if (isRemoval(event)) remove(flags.get(key), at)
    else if (event.environment === environment) {
      const flag = flags.get(key) ?? newFlag()
      flags.set(key, flag)
      apply(flag, event)
      track(flag, at)
    }
  }
  return flags
}

export function unleashSource(options: UnleashSourceOptions): FlagSource {
  const environment = options.environment ?? 'production'
  const now = options.now ?? Date.now
  return {
    kind: FlagSourceKind.Unleash,
    async histories(): Promise<FlagHistory[]> {
      const flags = replay(await readEvents(options), environment)
      const at = now()
      return [...flags].map(([key, flag]) => ({
        key,
        source: FlagSourceKind.Unleash,
        fromStart: true,
        events: withBake(flag.events, { now: at }),
      }))
    },
  }
}
