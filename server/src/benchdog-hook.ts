// POST /hooks/benchdog (Kiln Tracker FR-19, FR-20, WI-18): the audit sink of Benchdog posts each
// entry of its audit log (`webhookSink` of @benchdog-ts/core, joegaudet/benchdog PR #136). The
// route checks the signature first. This file reads the entry and acts on it.
import type { FlagEnv } from '@kiln/flags'
import { readValue } from '@kiln/github'
import { CycleEventKind, cycleEventOfAudit, type CycleEvent } from '@kiln/tracker'
import { OpsKind, releaseStepOf } from '@kiln/tracker-docs'
import { AuditEntryValue, type AuditEntryWire } from './benchdog.ts'
import type { Tracker } from './tracker.ts'

export interface BenchdogHookDeps {
  flagEnv: FlagEnv
  tracker?: Pick<Tracker, 'releaseFlag' | 'fileOps'>
  log: (line: string) => void
}

export interface BenchdogHookResult {
  /** The keys of the issues that moved to In release or Live. */
  moved: string[]
  /** The key of the new OPS issue, or null. */
  filed: string | null
}

/** The audit entry of a body, or null. */
function entryOf(body: string): AuditEntryWire | null {
  try {
    return readValue(AuditEntryValue, JSON.parse(body)).value as AuditEntryWire
  } catch {
    return null
  }
}

/** Moves the issues of the flag for the event of an entry, and files a halt in OPS. */
async function act(
  tracker: NonNullable<BenchdogHookDeps['tracker']>,
  entry: AuditEntryWire,
  flag: string,
  event: CycleEvent,
): Promise<BenchdogHookResult> {
  const step = releaseStepOf(event)
  const moved = step ? (await tracker.releaseFlag(flag, step, event.at)).moved : []
  if (event.kind !== CycleEventKind.Halted) return { moved, filed: null }
  const issue = {
    kind: OpsKind.Halted,
    flag,
    title: `The rollout of ${flag} halted: ${entry.reason ?? 'a guard tripped'}`,
    dedupe: `benchdog/${entry.environment}/${flag}/${entry.at}`,
  }
  return { moved, filed: await tracker.fileOps(issue, event.at) }
}

/**
 * Acts on one audit entry of the production environment of the flags. A rollout step over 0%
 * moves the merged issues of the flag to In release, `rollout.completed` moves them to Live, and
 * `rollout.halted` files an issue in OPS. A kill is the deliberate halt of an owner: it files
 * nothing. Gives null when the body is not an audit entry.
 */
export async function benchdogHook(
  body: string,
  deps: BenchdogHookDeps,
): Promise<BenchdogHookResult | null> {
  const entry = entryOf(body)
  if (!entry) return null
  const event = cycleEventOfAudit(entry, deps.flagEnv.KILN_FLAGS_ENVIRONMENT)
  const { flag } = entry
  const result =
    event && flag && deps.tracker
      ? await act(deps.tracker, entry, flag, event)
      : { moved: [], filed: null }
  // The log names the entry and the keys, never the reason or the flag state.
  const moved = result.moved.join(', ') || 'none'
  deps.log(
    `benchdog hook ${entry.seq ?? '-'} ${entry.action} ${flag ?? '-'}: moved ${moved}, filed ${result.filed ?? 'none'}`,
  )
  return result
}
