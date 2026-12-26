// GrowthBook: the features of the REST API. Kiln polls GET /api/v1/features and makes the events
// from the changes (`SnapshotHistory`). GrowthBook has revisions and an audit log, but a revision
// keeps the enabled state of an environment only with kill-switch gating, and the spec does not
// give the shape of the `details` of an audit entry. So the source has no history of its own.
// The fields are those of the OpenAPI spec of GrowthBook (FeatureV1, FeatureEnvironmentV1,
// FeatureForceRule, FeatureRolloutRule, FeatureExperimentRule and PaginationFields):
// https://github.com/growthbook/growthbook/blob/d5221699606693b6607c8e49f32b9c09d845473e/packages/back-end/generated/spec.yaml
// https://docs.growthbook.io/api#tag/features/operation/listFeatures
import { defineCodec, parseWith } from '@millwork-ts/core'
import { Enum } from '@real-enums/core'
import {
  UnreadableAnswer,
  bool,
  defineValue,
  list,
  num,
  one,
  orMissing,
  orNull,
  readValue,
  text,
  type Field,
  type Read,
  type ValueClass,
} from '@kiln/github'
import { snapshotSource, type PolledSource } from './polled.ts'
import { FlagSourceKind } from './source.ts'
import type { Exposures, SnapshotHistory } from './snapshots.ts'

/** The type of a rule (FeatureRule in the spec). */
export class GrowthBookRuleType extends Enum {
  static Force = GrowthBookRuleType.of('force')
  static Rollout = GrowthBookRuleType.of('rollout')
  static Experiment = GrowthBookRuleType.of('experiment')
  static ExperimentRef = GrowthBookRuleType.of('experiment-ref')
  static ContextualBanditRef = GrowthBookRuleType.of('contextual-bandit-ref')
  static SafeRollout = GrowthBookRuleType.of('safe-rollout')
}

export interface GrowthBookVariation {
  value: string
  weight: number
}

/** The fields of a rule that set the exposure. */
export interface GrowthBookRule {
  type: GrowthBookRuleType
  enabled: boolean
  /** A JSON targeting condition. Empty for all users. */
  condition?: string
  savedGroupTargeting?: unknown[]
  prerequisites?: unknown[]
  /** A force or a rollout rule has one value. An experiment rule has its variations. */
  value?: string | GrowthBookVariation[]
  coverage?: number
}

export interface GrowthBookEnvironment {
  enabled: boolean
  defaultValue: string
  rules: GrowthBookRule[]
}

/** The fields of a FeatureV1 that set the exposure. */
export interface GrowthBookFeature {
  id: string
  archived: boolean
  valueType: string
  environments: Record<string, GrowthBookEnvironment | undefined>
}

interface FeaturesPage {
  features: GrowthBookFeature[]
  hasMore: boolean
  nextOffset: number | null
}

/** A field with a codec of its own. Only the type checker reads `T`. */
const custom = <T>(codec: unknown): Field<T> => ({
  codec: codec as Field<T>['codec'],
  optional: false,
})

const RULE_TYPE = defineCodec<string, GrowthBookRuleType>({
  name: 'rule type',
  isValue: (raw): raw is GrowthBookRuleType => raw instanceof GrowthBookRuleType,
  parse(raw) {
    const type = typeof raw === 'string' ? GrowthBookRuleType.valueFor(raw) : undefined
    if (!type) throw new TypeError('not a rule type')
    return type
  },
  format: type => type.value,
})

/** The targeting lists: the source reads only their length. */
const ANY_LIST = defineCodec<unknown[], unknown[]>({
  name: 'list',
  isValue: (raw): raw is unknown[] => Array.isArray(raw),
  parse(raw) {
    if (!Array.isArray(raw)) throw new TypeError('not a list')
    return raw
  },
  format: raw => raw,
})

const VariationValue = defineValue<GrowthBookVariation>('growthbook-variation', {
  value: text(),
  weight: num(),
})

/** The value of a rule: a string, or the list of variations of an experiment. */
const RULE_VALUE = defineCodec<string | unknown[], string | Read<GrowthBookVariation>[]>({
  name: 'rule value',
  isValue: (raw): raw is string | Read<GrowthBookVariation>[] =>
    typeof raw === 'string' || Array.isArray(raw),
  parse(raw) {
    if (typeof raw === 'string') return raw
    if (!Array.isArray(raw)) throw new TypeError('not a string or a list of variations')
    return raw.map(
      item => parseWith(VariationValue.codec, item as never) as Read<GrowthBookVariation>,
    )
  },
  format: raw => raw as string | unknown[],
})

const RuleValue = defineValue<GrowthBookRule>('growthbook-rule', {
  type: custom(RULE_TYPE),
  enabled: bool(),
  condition: orMissing(text()),
  savedGroupTargeting: orMissing(custom(ANY_LIST)),
  prerequisites: orMissing(custom(ANY_LIST)),
  value: orMissing(custom(RULE_VALUE)),
  coverage: orMissing(num()),
})

const EnvironmentValue = defineValue<GrowthBookEnvironment>('growthbook-environment', {
  enabled: bool(),
  defaultValue: text(),
  rules: list(one(RuleValue)),
})

/** The environments of a feature, keyed by name. Each environment is strict. */
const ENVIRONMENTS = defineCodec<Record<string, unknown>, Record<string, unknown>>({
  name: 'environments',
  isValue: (raw): raw is Record<string, unknown> => typeof raw === 'object' && raw !== null,
  parse(raw) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
      throw new TypeError('not an object')
    const out: Record<string, unknown> = {}
    for (const [name, environment] of Object.entries(raw)) {
      try {
        out[name] = parseWith(EnvironmentValue.codec, environment as never)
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

const FeatureValue = defineValue<GrowthBookFeature>('growthbook-feature', {
  id: text(),
  archived: bool(),
  valueType: text(),
  environments: custom(ENVIRONMENTS),
})

const PageValue: ValueClass<FeaturesPage> = defineValue<FeaturesPage>('growthbook-features', {
  features: list(one(FeatureValue)),
  hasMore: bool(),
  nextOffset: orNull(num()),
})

/** Reads one page of GET /api/v1/features as a Millwork value, or throws with the bad field. */
export function readGrowthBookPage(raw: unknown): Read<FeaturesPage> {
  try {
    return readValue(PageValue, raw).value
  } catch (error) {
    if (error instanceof UnreadableAnswer)
      throw new Error(`Kiln cannot read the answer of GrowthBook: ${error.reason}.`, {
        cause: error,
      })
    throw error
  }
}

type Rule = Read<GrowthBookRule>
type Environment = Read<GrowthBookEnvironment>

/** A rule for a condition, a saved group or a prerequisite is for named users. */
const targeted = (rule: Rule) =>
  (!!rule.condition && rule.condition !== '{}') ||
  !!rule.savedGroupTargeting?.length ||
  !!rule.prerequisites?.length

/** The share of the users of an experiment that get a value on. */
function experimentShare(value: Rule['value'], on: (value: string) => boolean): number {
  const variations = Array.isArray(value) ? value : []
  const total = variations.reduce((sum, v) => sum + v.weight, 0)
  const share = variations.filter(v => on(v.value)).reduce((sum, v) => sum + v.weight, 0)
  return total ? share / total : 0
}

/** The share of the users that a rule catches, and the share of those that get a value on. */
function catchOf(rule: Rule, on: (value: string) => boolean): [number, number] {
  const { type, value } = rule
  const isOn = () => +(typeof value === 'string' && on(value))
  if (type === GrowthBookRuleType.Force) return [1, isOn()]
  if (type === GrowthBookRuleType.Rollout) return [rule.coverage ?? 1, isOn()]
  if (type === GrowthBookRuleType.Experiment)
    return [rule.coverage ?? 1, experimentShare(value, on)]
  // shortcut: a rule that links an experiment, a bandit or a safe rollout does not count. Read
  // the linked object when a team uses them for rollouts.
  return [0, 0]
}

/** The share of all users that get the feature in one environment, from 0 to 1. */
function exposureOf(environment: Environment | undefined, valueType: string): number {
  if (!environment?.enabled) return 0
  // The off variation: false for a boolean feature, else the default value of the environment.
  const off = valueType === 'boolean' ? 'false' : environment.defaultValue
  const on = (value: string) => value !== off
  // The SDK reads the rules in order. Users outside the coverage of a rule go to the next rule.
  let rest = 1
  let exposure = 0
  for (const rule of environment.rules) {
    if (!rule.enabled || targeted(rule)) continue
    const [coverage, share] = catchOf(rule, on)
    exposure += rest * coverage * share
    rest *= 1 - coverage
  }
  exposure += rest * +on(environment.defaultValue)
  return Math.min(1, Math.max(0, exposure))
}

/** The exposure of each feature that is not archived, keyed by its id. */
export function growthbookExposures(
  features: readonly Read<GrowthBookFeature>[],
  environment: string,
): Exposures {
  return new Map(
    features
      .filter(feature => !feature.archived)
      .map(feature => [
        feature.id,
        exposureOf(feature.environments[environment], feature.valueType),
      ]),
  )
}

/** The options, from the Till keys of `flagManifest` (see `configuredSources`). */
export interface GrowthBookSourceOptions {
  /**
   * KILN_GROWTHBOOK_URL: the host of the API. GrowthBook Cloud is `https://api.growthbook.io`.
   * When self-hosted, it is the host of the API of your GrowthBook.
   */
  url?: string
  /** KILN_GROWTHBOOK_TOKEN: a secret API key or a personal access token. */
  token: string
  /** KILN_FLAGS_ENVIRONMENT: the environment that users see. The default is `production`. */
  environment?: string
  /** No KILN_* key: reads only the features of this project id. */
  project?: string
  fetch?: typeof fetch
  now?: () => number
  /** The saved state of an earlier run. */
  history?: SnapshotHistory
}

/** Reads each page of GET /api/v1/features. */
async function readFeatures(options: GrowthBookSourceOptions): Promise<Read<GrowthBookFeature>[]> {
  const get = options.fetch ?? fetch
  const features: Read<GrowthBookFeature>[] = []
  let offset: number | null = 0
  while (offset !== null) {
    const url = new URL(`${options.url ?? 'https://api.growthbook.io'}/api/v1/features`)
    url.searchParams.set('limit', '100')
    url.searchParams.set('offset', String(offset))
    if (options.project) url.searchParams.set('projectId', options.project)
    const response = await get(url, {
      headers: { authorization: `Bearer ${options.token}`, accept: 'application/json' },
    })
    if (!response.ok) throw new Error(`The GrowthBook API answered ${response.status}`)
    const page = readGrowthBookPage(await response.json())
    features.push(...page.features)
    offset = page.hasMore ? page.nextOffset : null
  }
  return features
}

export function growthbookSource(options: GrowthBookSourceOptions): PolledSource {
  const environment = options.environment ?? 'production'
  return snapshotSource({
    kind: FlagSourceKind.GrowthBook,
    read: async () => growthbookExposures(await readFeatures(options), environment),
    now: options.now,
    history: options.history,
  })
}
