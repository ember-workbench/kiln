// Statsig: the feature gates of a project, from the Console API. Kiln polls the gates and makes
// the events from the changes (`SnapshotHistory`), so the history starts at the first poll.
// The API: "List Gates", GET /console/v1/gates (https://docs.statsig.com/console-api/gates).
// The fields are those of `ExternalGateDto` in https://api.statsig.com/openapi/20240601.json.
// The audit log (GET /console/v1/audit_logs) types its `changes` only as `object`, so Kiln does
// not read it.
// shortcut: no history before the first poll. "List Gate Versions"
// (GET /console/v1/gates/{id}/versions) gives each version of a gate, but costs one request for
// each gate. Read it when a team needs `fromStart`, within the limit of about 900 requests in
// 15 minutes.
import {
  UnreadableAnswer,
  bool,
  defineValue,
  list,
  num,
  one,
  orNull,
  orNullOrMissing,
  readValue,
  text,
  type Read,
  type ValueClass,
} from '@kiln/github'
import { snapshotSource, type PolledSource } from './polled.ts'
import { FlagSourceKind } from './source.ts'
import type { Exposures, SnapshotHistory } from './snapshots.ts'

// The wire types have only the fields that Kiln reads.

/** A condition of a rule. `public` is the condition "Everyone". */
export interface StatsigCondition {
  type: string
}

export interface StatsigRule {
  /** Of the users that meet the conditions of the rule, the percent that pass: 0 to 100. */
  passPercentage: number
  conditions: StatsigCondition[]
  /** The environments of the rule. Null or missing: all environments. */
  environments?: string[] | null
}

export interface StatsigGate {
  id: string
  isEnabled: boolean
  rules: StatsigRule[]
}

/** One page of the answer of "List Gates". */
export interface StatsigGatesPage {
  data: StatsigGate[]
  pagination: { nextPage: string | null }
}

const ConditionValue = defineValue<StatsigCondition>('statsig-condition', { type: text() })

const RuleValue = defineValue<StatsigRule>('statsig-rule', {
  passPercentage: num(),
  conditions: list(one(ConditionValue)),
  environments: orNullOrMissing(list(text())),
})

const GateValue = defineValue<StatsigGate>('statsig-gate', {
  id: text(),
  isEnabled: bool(),
  rules: list(one(RuleValue)),
})

const PaginationValue = defineValue<StatsigGatesPage['pagination']>('statsig-pagination', {
  nextPage: orNull(text()),
})

const PageValue: ValueClass<StatsigGatesPage> = defineValue<StatsigGatesPage>('statsig-gates', {
  data: list(one(GateValue)),
  pagination: one(PaginationValue),
})

/** Reads one page of "List Gates" as a Millwork value, or throws with the bad field. */
function readGatesPage(raw: unknown): Read<StatsigGatesPage> {
  try {
    return readValue(PageValue, raw).value
  } catch (error) {
    if (error instanceof UnreadableAnswer)
      throw new Error(`Kiln cannot read the answer of Statsig: ${error.reason}.`, { cause: error })
    throw error
  }
}

/**
 * The share of all users that pass the gate. Statsig uses the first rule that matches a user.
 * Kiln takes the first rule for all users: each condition is `public`, and a rule with no
 * conditions matches all users too. Rules for named users, segments or other fields come
 * before it for a few users only, so they do not count, as for Benchdog.
 */
function exposureOf(gate: Read<StatsigGate>, environment: string): number {
  if (!gate.isEnabled) return 0
  const everyone = gate.rules.find(
    rule =>
      (!rule.environments || rule.environments.includes(environment)) &&
      rule.conditions.every(condition => condition.type === 'public'),
  )
  return everyone ? Math.min(1, Math.max(0, everyone.passPercentage / 100)) : 0
}

/** The exposure of each gate, keyed by its ID (the name is a display name). */
export function statsigExposures(
  gates: readonly Read<StatsigGate>[],
  environment = 'production',
): Exposures {
  return new Map(gates.map(gate => [gate.id, exposureOf(gate, environment)]))
}

/** The options, from the Till keys of `flagManifest` (see `configuredSources`). */
export interface StatsigSourceOptions {
  /**
   * KILN_STATSIG_TOKEN: a Console API key. The key belongs to one project, so it selects the
   * project.
   */
  token: string
  /** No KILN_* key: the default is `https://statsigapi.net`. */
  baseUrl?: string
  /** KILN_FLAGS_ENVIRONMENT: the environment that users see. The default is `production`. */
  environment?: string
  fetch?: typeof fetch
  now?: () => number
  /** The saved state of an earlier run. */
  history?: SnapshotHistory
}

const PAGE_SIZE = 100

/** Reads each page of the gates. Archived and deleted gates are not in the list. */
async function listGates(options: StatsigSourceOptions): Promise<Read<StatsigGate>[]> {
  const get = options.fetch ?? fetch
  const base = (options.baseUrl ?? 'https://statsigapi.net').replace(/\/$/, '')
  const gates: Read<StatsigGate>[] = []
  // `nextPage` has no scheme ("statsigapi.net/console/v1/..."), so Kiln counts the pages.
  for (let page = 1; ; page += 1) {
    const response = await get(`${base}/console/v1/gates?page=${page}&limit=${PAGE_SIZE}`, {
      headers: { 'STATSIG-API-KEY': options.token, accept: 'application/json' },
    })
    if (!response.ok) throw new Error(`Statsig answered ${response.status}`)
    const body = readGatesPage(await response.json())
    gates.push(...body.data)
    if (!body.pagination.nextPage || body.data.length === 0) return gates
  }
}

export function statsigSource(options: StatsigSourceOptions): PolledSource {
  return snapshotSource({
    kind: FlagSourceKind.Statsig,
    read: async () => statsigExposures(await listGates(options), options.environment),
    now: options.now,
    history: options.history,
  })
}
