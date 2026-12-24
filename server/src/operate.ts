// Operate on the Kiln server (Kiln Tracker FR-3, WI-6): the flags of each source, the audit log
// of Benchdog, and the controls of a Benchdog rollout. The server reads each source through
// @kiln/flags, and the answer never holds a token or the URL of a database.
import { clientPayload, type AuditEntry, type ClientPayload, type Flag } from '@benchdog-ts/core'
import {
  FlagControl,
  FlagSourceKind,
  FlagStatus,
  benchdogSource,
  configuredSources,
  nextStep,
  withBake,
  type FlagEnv,
  type FlagHistory,
  type OperateAnswer,
  type OperateAuditEntry,
  type OperateFiled,
  type OperateFlag,
  type OperateSource,
} from '@kiln/flags'
import { CycleEventKind, exposureOf, type FlagState } from '@kiln/tracker'
import { DEFAULT_WORKFLOW, OpsKind, readWorkflow } from '@kiln/tracker-docs'
import { flagChecked } from '@kiln/telemetry'
import type { KilnDatabase } from '@kiln/db'
import { BenchdogError, benchdogAdmin, type BenchdogAdmin } from './benchdog.ts'
import { savedHistories } from './poll.ts'

const DAY = 86_400_000
/** A flag that gives each actor the same value for 30 days is stale (the Operate board). */
const STALE_MS = 30 * DAY
/** The entries of the audit log that Operate shows. */
const AUDIT_SHOWN = 20

export interface OperateDeps {
  db: KilnDatabase
  flagEnv: FlagEnv
  owners: readonly string[]
  fetch: typeof globalThis.fetch
  now: () => number
}

/** The admin API of the Benchdog of the settings, or null when the server has none. */
export function benchdogOf(deps: Pick<OperateDeps, 'flagEnv' | 'fetch'>): BenchdogAdmin | null {
  const { KILN_BENCHDOG_URL: url, KILN_BENCHDOG_TOKEN: token } = deps.flagEnv
  return url && token ? benchdogAdmin({ url, token, fetch: deps.fetch }) : null
}

/** The exposure of a Benchdog flag. The spreads give `Flag` the index signatures of `FlagState`. */
const exposureOfFlag = (flag: Flag) => exposureOf({ ...flag, gates: { ...flag.gates } })

const named = (flag: Flag) => [...(flag.gates?.groups ?? []), ...(flag.gates?.actors ?? [])]

/** The status of a flag that gives no actor a value by its share: On for named actors only. */
const zeroStatus = (flag: Flag) =>
  flag.enabled !== false && named(flag).length > 0 ? FlagStatus.On : FlagStatus.Off

/** The status of a flag before the check of its age, from its exposure and its last event. */
function currentStatus(flag: Flag, exposure: number, last: CycleEventKind | undefined) {
  if (exposure === 0) return zeroStatus(flag)
  if (exposure < 1) return FlagStatus.RollingOut
  return last === undefined || last === CycleEventKind.Completed
    ? FlagStatus.Live
    : FlagStatus.RollingOut
}

/** True when the flag gave each actor the same value for 30 days. */
function isStale(flag: Flag, exposure: number, lastChange: number | undefined, now: number) {
  const same = (exposure === 0 || exposure === 1) && named(flag).length === 0
  // shortcut: the last change comes from the last 500 entries of the audit log. A flag with no
  // entry in them is not marked stale. Read more pages when a log grows past that.
  return same && lastChange !== undefined && now - lastChange >= STALE_MS
}

/** The status of a Benchdog flag, from the flag and the events of its audit log. */
function statusOf(
  flag: Flag,
  history: FlagHistory | undefined,
  lastChange: number | undefined,
  now: number,
) {
  const exposure = exposureOfFlag(flag)
  const last = withBake(history?.events ?? [], { now }).at(-1)?.kind
  if (exposure === 0 && (last === CycleEventKind.Killed || last === CycleEventKind.Halted))
    return FlagStatus.Halted
  return isStale(flag, exposure, lastChange, now)
    ? FlagStatus.Stale
    : currentStatus(flag, exposure, last)
}

const exposureOfState = (state: AuditEntry['before']) =>
  state ? exposureOf(state as FlagState) : null

function auditEntry(entry: AuditEntry): OperateAuditEntry {
  return {
    action: entry.action,
    flag: entry.flag ?? null,
    actor: entry.actor.name ?? entry.actor.id,
    reason: entry.reason ?? null,
    at: entry.at,
    before: exposureOfState(entry.before),
    after: exposureOfState(entry.after),
  }
}

/** The flags and the audit log of one environment of Benchdog. */
async function benchdogPart(benchdog: BenchdogAdmin, environment: string, now: number) {
  const [environments, set, entries] = await Promise.all([
    benchdog.environments(),
    benchdog.flags(environment),
    benchdog.audit(environment),
  ])
  const histories = await benchdogSource({ audit: async () => entries, environment }).histories()
  const lastChange = new Map<string, number>()
  for (const entry of entries) {
    if (entry.flag && !lastChange.has(entry.flag)) lastChange.set(entry.flag, Date.parse(entry.at))
  }
  const flags = Object.values(set.flags)
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((flag): OperateFlag => ({
      key: flag.key,
      source: FlagSourceKind.Benchdog.value,
      exposure: exposureOfFlag(flag),
      groups: flag.gates?.groups ?? [],
      status: statusOf(
        flag,
        histories.find(history => history.key === flag.key),
        lastChange.get(flag.key),
        now,
      ).value,
      link: null,
    }))
  return { environments, flags, audit: entries.slice(0, AUDIT_SHOWN).map(auditEntry) }
}

/** The page of a read-only flag at its provider. Only Waffle has one now: the Django admin. */
function linkOf(kind: FlagSourceKind, key: string, env: FlagEnv): string | null {
  if (kind !== FlagSourceKind.Waffle || !env.KILN_WAFFLE_ADMIN_URL) return null
  const model = key.slice(0, key.indexOf(':'))
  return new URL(`waffle/${model}/`, env.KILN_WAFFLE_ADMIN_URL.replace(/\/?$/, '/')).href
}

const readOnlyStatus = (exposure: number) =>
  exposure === 0 ? FlagStatus.Off : exposure === 1 ? FlagStatus.On : FlagStatus.Partial

type Saved = Awaited<ReturnType<typeof savedHistories>>

/** The flags of the polled sources, from their last saved poll. */
function readOnlyFlags(kinds: readonly FlagSourceKind[], saved: Saved, env: FlagEnv) {
  const readOnly: OperateFlag[] = []
  for (const kind of kinds) {
    const flags = saved.get(kind)?.history.toJSON().flags ?? {}
    for (const [key, { exposure }] of Object.entries(flags).sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      if (exposure === null) continue
      readOnly.push({
        key,
        source: kind.value,
        exposure,
        groups: [],
        status: readOnlyStatus(exposure).value,
        link: linkOf(kind, key, env),
      })
    }
  }
  return readOnly
}

/** How the server reads a source: Waffle by SQL or by its view. Another source has one way. */
const viaOf = (kind: FlagSourceKind, env: FlagEnv) =>
  kind === FlagSourceKind.Waffle ? (env.KILN_WAFFLE_DATABASE_URL ? 'database' : 'view') : null

type Part = Awaited<ReturnType<typeof benchdogPart>>

/** The part of Benchdog, or the words of its error. A server with no Benchdog has neither. */
async function benchdogOrError(
  deps: OperateDeps,
  environment: string,
): Promise<{ part: Part | null; error: string | null }> {
  const benchdog = benchdogOf(deps)
  if (!benchdog) return { part: null, error: null }
  try {
    return { part: await benchdogPart(benchdog, environment, deps.now()), error: null }
  } catch (error) {
    return { part: null, error: error instanceof BenchdogError ? error.message : 'Benchdog failed' }
  }
}

/** The answer of GET /operate for one environment. */
export async function operateAnswer(deps: OperateDeps, requested?: string): Promise<OperateAnswer> {
  const env = deps.flagEnv
  const environment = requested || env.KILN_FLAGS_ENVIRONMENT
  const kinds = configuredSources(env)
  const saved = await savedHistories(deps.db)
  const { part, error } = await benchdogOrError(deps, environment)
  const { environments, flags, audit } = part ?? {
    environments: [environment],
    flags: [],
    audit: [],
  }
  const readOnly =
    environment === env.KILN_FLAGS_ENVIRONMENT ? readOnlyFlags(kinds, saved, env) : []
  const sources = kinds.map((kind): OperateSource => ({
    kind: kind.value,
    connected: kind !== FlagSourceKind.Benchdog || error === null,
    via: viaOf(kind, env),
    polledAt: saved.get(kind)?.polledAt.toISOString() ?? null,
    error: kind === FlagSourceKind.Benchdog ? error : null,
  }))
  return {
    environment,
    environments,
    flags: [...flags, ...readOnly],
    audit,
    sources,
    filed: await filedIssues(deps.db),
  }
}

/** The labels of the OPS issues, as `OpsKind` of @kiln/tracker-docs gives them. */
const OPS_KINDS = OpsKind.values.map(kind => kind.value)

/**
 * The open issues that Benchdog filed (FR-19), the newest first, from the projection. An issue
 * in a finished state (Done, Canceled, Live) is not open.
 */
async function filedIssues(db: KilnDatabase): Promise<OperateFiled[]> {
  const rows = await db
    .selectFrom('tracker_issues as i')
    .innerJoin('tracker_teams as t', join =>
      join.onRef('t.workspace', '=', 'i.workspace').onRef('t.team', '=', 'i.team'),
    )
    .select([
      'i.key',
      'i.team',
      'i.title',
      'i.state',
      'i.priority',
      'i.labels',
      'i.estimate_median',
      'i.created_at',
      't.workflow',
    ])
    .where('i.created_by', '=', 'benchdog')
    .orderBy('i.created_at', 'desc')
    .execute()
  return rows.flatMap(row => {
    const workflow = readWorkflow(parsed(row.workflow)) ?? DEFAULT_WORKFLOW
    const state = workflow.find(s => s.id === row.state)
    if (!state || state.category.finished) return []
    const labels = parsed(row.labels)
    const kind = Array.isArray(labels) ? labels.find(label => OPS_KINDS.includes(label)) : null
    return [
      {
        key: row.key,
        team: row.team,
        title: row.title,
        state: state.name,
        category: state.category.value,
        priority: row.priority,
        kind: typeof kind === 'string' ? kind : null,
        likelyDays: row.estimate_median,
        at: row.created_at.toISOString(),
      },
    ]
  })
}

/** A JSON column: Postgres gives the value, PGlite may give the text. */
export const parsed = (raw: unknown): unknown => (typeof raw === 'string' ? JSON.parse(raw) : raw)

export class ControlError extends Error {
  override name = 'ControlError'
  constructor(
    message: string,
    readonly status: 404 | 409 | 502,
  ) {
    super(message)
  }
}

/** The share of a control that writes the flag, and the reason that names the owner. */
function stepOf(flag: Flag, key: string, control: FlagControl, login: string) {
  if (control === FlagControl.Restart)
    return { percent: 5, reason: `${login} started ${key} again at 5% in Kiln` }
  const percent = nextStep(Math.round(exposureOfFlag(flag) * 100))
  if (percent === null) throw new ControlError(`The rollout of ${key} is at 100%`, 409)
  return { percent, reason: `${login} stepped ${key} to ${percent}% in Kiln` }
}

/**
 * Steps a rollout to its next step, halts it with the kill of Benchdog, or starts it again at
 * 5%. Benchdog writes the audit entry with the actor of the token, so the reason names the owner.
 */
// skillsaw-exempt CQ-PARAM: an exported function; this polish round keeps its parameters
export async function runControl(
  deps: OperateDeps,
  environment: string,
  key: string,
  control: FlagControl,
  login: string,
): Promise<void> {
  const benchdog = benchdogOf(deps)
  if (!benchdog) throw new ControlError('The server has no Benchdog', 404)
  try {
    if (control === FlagControl.Halt)
      return await benchdog.kill(environment, key, `${login} halted ${key} in Kiln`)
    const { flag, etag } = await benchdog.flag(environment, key)
    const { percent, reason } = stepOf(flag, key, control, login)
    const gates = { ...flag.gates, percentageOfActors: percent }
    await benchdog.put(environment, { ...flag, enabled: true, gates }, etag, reason)
  } catch (error) {
    if (error instanceof BenchdogError)
      throw new ControlError(error.message, error.status === 404 ? 404 : 502)
    throw error
  }
}

/**
 * The flags of Kiln for the app (FR-2): the client payload of Benchdog for the login of the
 * session. The group `owners` is the owners of the settings. With no Benchdog, or when it does
 * not answer, the payload has no flag, so each flag keeps its default.
 */
export async function kilnFlags(deps: OperateDeps, login: string | null): Promise<ClientPayload> {
  const empty = { generatedAt: new Date(deps.now()).toISOString(), flags: {} }
  const benchdog = benchdogOf(deps)
  if (!benchdog) return empty
  try {
    const set = await benchdog.flags(deps.flagEnv.KILN_FLAGS_ENVIRONMENT)
    const payload = clientPayload(set, login ? { actor: { id: login } } : {}, {
      groups: { owners: actor => deps.owners.includes(actor.id) },
      clock: deps.now,
    })
    // Benchdog Observe: the variation of each flag goes on the span of the request.
    for (const [key, { variation }] of Object.entries(payload.flags)) flagChecked(key, variation)
    return payload
  } catch {
    return empty
  }
}
