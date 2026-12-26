// The Operate area (Kiln Tracker FR-3, WI-6): the answer of GET /operate of the Kiln server. The
// server writes it from the flag sources, and the app reads it as a Millwork value. The answer
// has no token and no URL of a database. The app imports `@kiln/flags/operate`, so its bundle
// does not get the readers of each provider (NFR-1).
import { Enum } from '@real-enums/core'
import {
  UnreadableAnswer,
  bool,
  defineValue,
  list,
  num,
  one,
  orNull,
  readValue,
  text,
} from '@kiln/github'

export { FlagSourceKind, FlagSourceLevel } from './source.ts'

/** The steps of a guarded rollout, in percent. After 100%, the bake of 24 hours gives Live. */
export const ROLLOUT_STEPS = [5, 25, 50, 100] as const

/** The first step over this percent, or null at 100%. */
export function nextStep(percent: number): number | null {
  return ROLLOUT_STEPS.find(step => step > percent) ?? null
}

/** The controls of a Benchdog rollout: the last part of POST /operate/flags/{key}/{control}. */
export class FlagControl extends Enum {
  /** To the next step of 5%, 25%, 50% and 100%. */
  static Step = FlagControl.of('step')
  /** The kill of Benchdog: each actor gets the off value. */
  static Halt = FlagControl.of('halt')
  /** A halted rollout starts again at 5%. */
  static Restart = FlagControl.of('restart')
}

/** The state of a flag in one environment. The tone is the colour of its badge, with the word. */
export class FlagStatus extends Enum {
  readonly word: string
  readonly tone: 'ok' | 'info' | 'warn' | 'fail' | 'neutral' | 'amber'

  constructor(value: string, word: string, tone: FlagStatus['tone']) {
    super(value)
    this.word = word
    this.tone = tone
  }

  static Off = FlagStatus.of('off', 'Off', 'neutral')
  /** On for each actor, or for named groups only. */
  static On = FlagStatus.of('on', 'On', 'ok')
  /** A read-only flag that some of the users get. */
  static Partial = FlagStatus.of('partial', 'Partly on', 'info')
  static RollingOut = FlagStatus.of('rolling-out', 'Rolling out', 'amber')
  /** 100% for the bake of 24 hours with no halt. */
  static Live = FlagStatus.of('live', 'Live', 'ok')
  /** Benchdog or an owner stopped the rollout, and each actor gets the off value. */
  static Halted = FlagStatus.of('halted', 'Halted', 'fail')
  /** Each actor gets the same value, and nobody changed the flag for 30 days. */
  static Stale = FlagStatus.of('stale', 'Stale', 'warn')
}

export interface OperateFlag {
  key: string
  /** The value of its `FlagSourceKind`. */
  source: string
  /** The share of the actors that get the flag, from 0 to 1. */
  exposure: number
  /** The named groups that get the flag, such as `owners`. */
  groups: readonly string[]
  /** The value of its `FlagStatus`. */
  status: string
  /** The page of the flag at a read-only provider, or null. */
  link: string | null
}

/** One entry of the audit log of Benchdog, with the exposure before and after it. */
export interface OperateAuditEntry {
  action: string
  flag: string | null
  actor: string
  reason: string | null
  at: string
  before: number | null
  after: number | null
}

export interface OperateSource {
  /** The value of its `FlagSourceKind`. */
  kind: string
  /** False when the source did not answer. `error` then says why. */
  connected: boolean
  /** How Kiln reads Waffle: `database` or `view`. Null for the other sources. */
  via: string | null
  /** The time of the last poll of a polled source, or null. */
  polledAt: string | null
  error: string | null
}

/** An open issue that Benchdog filed in OPS (FR-19, WI-18): a halt or a stale flag. */
export interface OperateFiled {
  /** The key of the issue, or null before the server gave it. */
  key: string | null
  team: string
  title: string
  /** The name of the state in the workflow of the team. */
  state: string
  /** The value of the `StateCategory` of the state. */
  category: string
  /** The value of its `Priority`. */
  priority: string
  /** The label of its `OpsKind` (`rollout-halted` or `stale-flag`), or null. */
  kind: string | null
  /** The likely days of its estimate, or null. */
  likelyDays: number | null
  /** When Benchdog filed it. */
  at: string
}

export interface OperateAnswer {
  environment: string
  environments: readonly string[]
  flags: readonly OperateFlag[]
  audit: readonly OperateAuditEntry[]
  sources: readonly OperateSource[]
  filed: readonly OperateFiled[]
}

const FlagValue = defineValue<OperateFlag>('operate-flag', {
  key: text(),
  source: text(),
  exposure: num(),
  groups: list(text()),
  status: text(),
  link: orNull(text()),
})

const AuditValue = defineValue<OperateAuditEntry>('operate-audit-entry', {
  action: text(),
  flag: orNull(text()),
  actor: text(),
  reason: orNull(text()),
  at: text(),
  before: orNull(num()),
  after: orNull(num()),
})

const SourceValue = defineValue<OperateSource>('operate-source', {
  kind: text(),
  connected: bool(),
  via: orNull(text()),
  polledAt: orNull(text()),
  error: orNull(text()),
})

const FiledValue = defineValue<OperateFiled>('operate-filed', {
  key: orNull(text()),
  team: text(),
  title: text(),
  state: text(),
  category: text(),
  priority: text(),
  kind: orNull(text()),
  likelyDays: orNull(num()),
  at: text(),
})

export const OperateAnswerValue = defineValue<OperateAnswer>('operate-answer', {
  environment: text(),
  environments: list(text()),
  flags: list(one(FlagValue)),
  audit: list(one(AuditValue)),
  sources: list(one(SourceValue)),
  filed: list(one(FiledValue)),
})

/** Reads the answer of GET /operate, or throws with the field that the server sent wrong. */
export function readOperateAnswer(raw: unknown): OperateAnswer {
  try {
    return readValue(OperateAnswerValue, raw).value as OperateAnswer
  } catch (error) {
    if (error instanceof UnreadableAnswer)
      throw new Error(`Kiln cannot read the answer of Operate: ${error.reason}.`, { cause: error })
    throw error
  }
}
