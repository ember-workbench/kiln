// Vercel Flags: the REST API keeps each version of a flag, with the full config of each
// environment. So Kiln reads the history from the start, and needs no poll.
// - List flags: GET /v1/projects/{project}/feature-flags/flags
//   (https://vercel.com/docs/rest-api/feature-flags/list-flags-1)
// - List flag versions: GET /v1/projects/{project}/feature-flags/flags/{flag}/versions
//   (https://vercel.com/docs/rest-api/feature-flags/list-flag-versions)
// The shapes are those of the OpenAPI document (https://openapi.vercel.sh/) and of the types of
// the Vercel CLI (https://github.com/vercel/vercel/blob/main/packages/cli/src/util/flags/types.ts).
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
  type ValueClass,
} from '@kiln/github'
import { CycleEventKind, type CycleEvent } from '@kiln/tracker'
import { FlagSourceKind, withBake, type FlagHistory, type FlagSource } from './source.ts'

// The wire types have only the fields that Kiln reads.

interface VariantOutcome {
  type: 'variant'
  variantId: string
}

interface SplitOutcome {
  type: 'split'
  /** Relative weights: the CLI says Vercel normalizes them to percentages. */
  weights: Record<string, number>
}

interface RolloutSlot {
  durationMs: number
  promille: number
}

/**
 * A progressive rollout: from `startTimestamp`, each slot serves `promille` of the traffic to
 * `rollToVariantId` for `durationMs`. Then `finalPromille` (default 100%) stays. A promille here
 * is 1/1000 of a percent, so 100% is 100_000 (the CLI, `packages/cli/src/commands/flags/rollout.ts`).
 */
interface RolloutOutcome {
  type: 'rollout'
  startTimestamp: number
  rollFromVariantId: string
  rollToVariantId: string
  finalPromille?: number | undefined
  slots: RolloutSlot[]
}

interface ExperimentOutcome {
  type: 'experiment'
}

/** The CLI also knows an experiment outcome. It is not in the OpenAPI document. */
type Outcome = VariantOutcome | SplitOutcome | RolloutOutcome | ExperimentOutcome

interface VercelReuse {
  active: boolean
  environment: string
}

interface VercelRule {
  /** Kiln reads only the number of conditions. */
  conditions: unknown[]
  outcome: Outcome
}

export interface VercelEnvironment {
  active: boolean
  /** When active, the environment uses the config of another environment. */
  reuse?: VercelReuse | undefined
  /** The variant that the environment serves while it is not active. */
  pausedOutcome?: VariantOutcome | undefined
  fallthrough: Outcome
  rules: VercelRule[]
}

interface VercelVariant {
  id: string
  /** Any JSON value. Kiln compares it with `false` only. */
  value: unknown
}

/** The `data` of a flag version: the fields that Kiln reads. */
export interface VercelFlagData {
  /** `active` or `archived`. */
  state?: string | undefined
  variants: VercelVariant[]
  environments: Record<string, VercelEnvironment>
}

interface VercelFlag {
  id: string
  slug: string
}

interface VercelVersion {
  createdAt: number
  data: VercelFlagData
}

interface Pagination {
  next?: string | null | undefined
  cursor?: string | null | undefined
  hasNext?: boolean | undefined
}

interface FlagsPage {
  data: VercelFlag[]
  pagination?: Pagination | undefined
}

interface VersionsPage {
  versions: VercelVersion[]
  pagination?: Pagination | undefined
}

/* The Millwork values of the answers ------------------------------------------------------- */

/** A field with a codec of its own. Only the type checker reads `T`. */
const custom = <T>(codec: unknown): Field<T> => ({
  codec: codec as Field<T>['codec'],
  optional: false,
})

const isObject = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw)

/** Parses with a codec, and puts `name` before the path of a bad field. */
function parseAt(codec: Field<unknown>['codec'], raw: unknown, name: string): unknown {
  try {
    return parseWith(codec, raw as never)
  } catch (error) {
    throw new TypeError(`${name}: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    })
  }
}

/** Any JSON value, such as the value of a variant. */
const ANY = defineCodec<unknown, unknown>({
  name: 'any value',
  isValue: (raw): raw is unknown => raw !== undefined,
  parse: raw => raw,
  format: raw => raw,
})

/** The conditions of a rule: the source reads only their number. */
const ANY_LIST = defineCodec<unknown[], unknown[]>({
  name: 'list',
  isValue: (raw): raw is unknown[] => Array.isArray(raw),
  parse(raw) {
    if (!Array.isArray(raw)) throw new TypeError('not a list')
    return raw
  },
  format: raw => raw,
})

/** The weights of a split, keyed by variant ID. */
const WEIGHTS = defineCodec<Record<string, unknown>, Record<string, number>>({
  name: 'weights',
  isValue: (raw): raw is Record<string, number> => isObject(raw),
  parse(raw) {
    if (!isObject(raw)) throw new TypeError('not an object')
    for (const [variant, weight] of Object.entries(raw))
      if (typeof weight !== 'number' || !Number.isFinite(weight))
        throw new TypeError(`${variant}: not a number`)
    return raw as Record<string, number>
  },
  format: raw => raw,
})

const VariantOutcomeValue = defineValue<VariantOutcome>('vercel-variant-outcome', {
  type: text<'variant'>(),
  variantId: text(),
})

const SplitOutcomeValue = defineValue<SplitOutcome>('vercel-split-outcome', {
  type: text<'split'>(),
  weights: custom(WEIGHTS),
})

const SlotValue = defineValue<RolloutSlot>('vercel-rollout-slot', {
  durationMs: num(),
  promille: num(),
})

const RolloutOutcomeValue = defineValue<RolloutOutcome>('vercel-rollout-outcome', {
  type: text<'rollout'>(),
  startTimestamp: num(),
  rollFromVariantId: text(),
  rollToVariantId: text(),
  finalPromille: orMissing(num()),
  slots: list(one(SlotValue)),
})

const OUTCOME_CLASSES: Record<string, ValueClass<Outcome> | undefined> = {
  variant: VariantOutcomeValue,
  split: SplitOutcomeValue,
  rollout: RolloutOutcomeValue,
}

/** An outcome: its `type` selects the value class. An experiment keeps only its type. */
const OUTCOME = defineCodec<Record<string, unknown>, Read<Outcome>>({
  name: 'outcome',
  isValue: (raw): raw is Read<Outcome> => isObject(raw),
  parse(raw) {
    if (!isObject(raw)) throw new TypeError('not an object')
    if (raw.type === 'experiment') return { type: 'experiment' }
    const cls = typeof raw.type === 'string' ? OUTCOME_CLASSES[raw.type] : undefined
    if (!cls) throw new TypeError(`type: unknown outcome ${String(raw.type)}`)
    return parseWith(cls.codec, raw as never) as Read<Outcome>
  },
  format: raw => raw as Record<string, unknown>,
})

const ReuseValue = defineValue<VercelReuse>('vercel-reuse', {
  active: bool(),
  environment: text(),
})

const RuleValue = defineValue<VercelRule>('vercel-rule', {
  conditions: custom(ANY_LIST),
  outcome: custom(OUTCOME),
})

const EnvironmentValue = defineValue<VercelEnvironment>('vercel-environment', {
  active: bool(),
  reuse: orMissing(one(ReuseValue)),
  pausedOutcome: orMissing(one(VariantOutcomeValue)),
  fallthrough: custom(OUTCOME),
  rules: list(one(RuleValue)),
})

/** The environments of a flag, keyed by name. Each environment is strict. */
const ENVIRONMENTS = defineCodec<Record<string, unknown>, Record<string, unknown>>({
  name: 'environments',
  isValue: (raw): raw is Record<string, unknown> => isObject(raw),
  parse(raw) {
    if (!isObject(raw)) throw new TypeError('not an object')
    const out: Record<string, unknown> = {}
    for (const [name, config] of Object.entries(raw))
      out[name] = parseAt(EnvironmentValue.codec, config, name)
    return out
  },
  format: raw => raw,
})

const VariantValue = defineValue<VercelVariant>('vercel-variant', {
  id: text(),
  value: custom(ANY),
})

const FlagDataValue = defineValue<VercelFlagData>('vercel-flag-data', {
  state: orMissing(text()),
  variants: list(one(VariantValue)),
  environments: custom(ENVIRONMENTS),
})

const FlagValue = defineValue<VercelFlag>('vercel-flag', { id: text(), slug: text() })

const VersionValue = defineValue<VercelVersion>('vercel-version', {
  createdAt: num(),
  data: one(FlagDataValue),
})

const PaginationValue = defineValue<Pagination>('vercel-pagination', {
  next: orNullOrMissing(text()),
  cursor: orNullOrMissing(text()),
  hasNext: orMissing(bool()),
})

const FlagsPageValue = defineValue<FlagsPage>('vercel-flags', {
  data: list(one(FlagValue)),
  pagination: orMissing(one(PaginationValue)),
})

const VersionsPageValue = defineValue<VersionsPage>('vercel-versions', {
  versions: list(one(VersionValue)),
  pagination: orMissing(one(PaginationValue)),
})

/** Reads an answer of the API as a Millwork value, or throws with the bad field. */
function readAnswer<W>(cls: ValueClass<W>, raw: unknown): Read<W> {
  try {
    return readValue(cls, raw).value
  } catch (error) {
    if (error instanceof UnreadableAnswer)
      throw new Error(`Kiln cannot read the answer of Vercel Flags: ${error.reason}.`, {
        cause: error,
      })
    throw error
  }
}

const PERCENT_100 = 100_000

/** The off variant: the false variant of a boolean flag, else the variant served while paused. */
function offVariant(
  flag: Read<VercelFlagData>,
  config: Read<VercelEnvironment>,
): string | undefined {
  return (
    flag.variants.find(variant => variant.value === false)?.id ?? config.pausedOutcome?.variantId
  )
}

/** The share of the rollout at the time `at`, from 0 to 1. */
function rolloutShare(outcome: Read<RolloutOutcome>, at: number): number {
  if (at < outcome.startTimestamp) return 0
  let end = outcome.startTimestamp
  for (const slot of outcome.slots) {
    end += slot.durationMs
    if (at < end) return slot.promille / PERCENT_100
  }
  return (outcome.finalPromille ?? PERCENT_100) / PERCENT_100
}

function outcomeExposure(outcome: Read<Outcome>, off: string | undefined, at: number): number {
  const on = (variant: string) => (variant === off ? 0 : 1)
  switch (outcome.type) {
    case 'variant':
      return on(outcome.variantId)
    case 'split': {
      const weights = Object.entries(outcome.weights)
      const total = weights.reduce((sum, [, weight]) => sum + weight, 0)
      const share = weights.reduce((sum, [variant, weight]) => sum + on(variant) * weight, 0)
      return total > 0 ? share / total : 0
    }
    case 'rollout': {
      const share = rolloutShare(outcome, at)
      return share * on(outcome.rollToVariantId) + (1 - share) * on(outcome.rollFromVariantId)
    }
    default:
      // shortcut: an experiment counts as 0. Read the weights of `flag.experiment` when a team
      // uses experiments.
      return 0
  }
}

function configOf(
  flag: Read<VercelFlagData>,
  environment: string,
): Read<VercelEnvironment> | undefined {
  const config = flag.environments[environment]
  return config?.reuse?.active ? flag.environments[config.reuse.environment] : config
}

/** The outcome for all users: the first rule with no condition, else the fallthrough. */
const servedOutcome = (config: Read<VercelEnvironment>) =>
  config.rules.find(rule => rule.conditions.length === 0)?.outcome ?? config.fallthrough

/**
 * The share of all users in the environment that get the feature at the time `at`, from 0 to 1.
 * A flag that is off gives 0. Rules with conditions (segments, named users) and the targets do
 * not count. A rule with no condition is for all users, so the first one decides.
 */
export function vercelExposure(
  flag: Read<VercelFlagData>,
  environment: string,
  at: number,
): number {
  const config = configOf(flag, environment)
  if (!config?.active) return 0
  const outcome = servedOutcome(config)
  return Math.min(1, Math.max(0, outcomeExposure(outcome, offVariant(flag, config), at)))
}

/** The times in [from, to) when the exposure of the config can change with no new version. */
function stageStarts(
  flag: Read<VercelFlagData>,
  environment: string,
  from: number,
  to: number,
): number[] {
  const config = configOf(flag, environment)
  const outcome = config && servedOutcome(config)
  if (outcome?.type !== 'rollout') return []
  const starts = [outcome.startTimestamp]
  for (const slot of outcome.slots) starts.push(starts.at(-1)! + slot.durationMs)
  return starts.filter(at => at > from && at < to)
}

/** The events of one flag from its versions: steps, kills, and a removal for an archive. */
export function vercelEvents(
  versions: readonly Read<VercelVersion>[],
  environment: string,
  now: number,
): CycleEvent[] {
  const sorted = versions.filter(v => v.createdAt <= now).sort((a, b) => a.createdAt - b.createdAt)
  const events: CycleEvent[] = []
  let exposure = 0
  let removed = false
  sorted.forEach((version, index) => {
    if (version.data.state === 'archived') {
      if (!removed) events.push({ kind: CycleEventKind.Removed, at: version.createdAt })
      removed = true
      exposure = 0
      return
    }
    removed = false
    const end = sorted[index + 1]?.createdAt ?? now
    const times = [
      version.createdAt,
      ...stageStarts(version.data, environment, version.createdAt, end),
    ]
    for (const at of times) {
      const after = vercelExposure(version.data, environment, at)
      if (after === exposure) continue
      events.push(
        after === 0
          ? { kind: CycleEventKind.Killed, at, exposure: 0 }
          : { kind: CycleEventKind.Step, at, exposure: after },
      )
      exposure = after
    }
  })
  return events
}

/** The options, from the Till keys of `flagManifest` (see `configuredSources`). */
export interface VercelFlagsSourceOptions {
  /** KILN_VERCEL_TOKEN: a Vercel access token that can read the project. */
  token: string
  /** KILN_VERCEL_PROJECT: the ID or the name of the project. */
  project: string
  /** KILN_VERCEL_TEAM: the ID of the team of the project. A project of a team needs it. */
  team?: string
  /** No KILN_* key: the base URL of the REST API. The default is `https://api.vercel.com`. */
  baseUrl?: string
  /** KILN_FLAGS_ENVIRONMENT: the environment that users see. The default is `production`. */
  environment?: string
  fetch?: typeof fetch
  now?: () => number
}

export function vercelFlagsSource(options: VercelFlagsSourceOptions): FlagSource {
  const get = options.fetch ?? fetch
  const environment = options.environment ?? 'production'
  const now = options.now ?? Date.now
  const flagsPath = `/v1/projects/${encodeURIComponent(options.project)}/feature-flags/flags`

  async function read<W>(
    cls: ValueClass<W>,
    path: string,
    query: Record<string, string>,
  ): Promise<Read<W>> {
    const url = new URL(path, options.baseUrl ?? 'https://api.vercel.com')
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
    if (options.team) url.searchParams.set('teamId', options.team)
    const response = await get(url, {
      headers: { authorization: `Bearer ${options.token}`, accept: 'application/json' },
    })
    if (!response.ok) throw new Error(`The Vercel API answered ${response.status} for ${path}`)
    return readAnswer(cls, await response.json())
  }

  /**
   * Each page of a list. The cursor is `pagination.next`, or `pagination.cursor` when
   * `pagination.hasNext` is true, as the CLI reads it
   * (https://github.com/vercel/vercel/blob/main/packages/cli/src/util/flags/get-flags.ts).
   */
  async function pages<W extends { pagination?: Pagination | undefined }>(
    cls: ValueClass<W>,
    path: string,
    query: Record<string, string>,
  ) {
    const all: Read<W>[] = []
    let cursor: string | null | undefined
    do {
      const page = await read(cls, path, cursor ? { ...query, cursor } : query)
      all.push(page)
      cursor = page.pagination?.next ?? (page.pagination?.hasNext ? page.pagination.cursor : null)
    } while (cursor)
    return all
  }

  return {
    kind: FlagSourceKind.VercelFlags,
    async histories(): Promise<FlagHistory[]> {
      const at = now()
      // The list gives only active flags by default. An archived flag gives its removal.
      // shortcut: a deleted flag is not in either list, so it gives no Removed event. Read the
      // audit log of the team when Kiln needs the removal of a deleted flag.
      const flags: Read<VercelFlag>[] = []
      for (const state of ['active', 'archived']) {
        const found = await pages(FlagsPageValue, flagsPath, { state })
        flags.push(...found.flatMap(page => page.data))
      }
      const histories: FlagHistory[] = []
      for (const flag of flags) {
        // No `environment` query: an archive can change no environment. Kiln reads production.
        const versions = (
          await pages(VersionsPageValue, `${flagsPath}/${encodeURIComponent(flag.id)}/versions`, {
            limit: '100',
          })
        ).flatMap(page => page.versions)
        histories.push({
          key: flag.slug,
          source: FlagSourceKind.VercelFlags,
          fromStart: true,
          events: withBake(vercelEvents(versions, environment, at), { now: at }),
        })
      }
      return histories
    },
  }
}
