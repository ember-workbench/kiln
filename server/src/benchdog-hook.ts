// POST /hooks/benchdog (Kiln Tracker FR-19, FR-20, WI-18): the audit sink of Benchdog posts each
// entry of its audit log (`webhookSink` of @benchdog-ts/core, ember-workbench/benchdog PR #136). The
// route checks the signature first. This file reads the entry and acts on it.
import type { FlagEnv } from '@kiln/flags'
import { readValue } from '@kiln/github'
import { CycleEventKind, cycleEventOfAudit } from '@kiln/tracker'
import { OpsKind, releaseStepOf } from '@kiln/tracker-docs'
import { AuditEntryValue, type AuditEntryWire } from './benchdog.ts'
import type { Tracker } from './tracker.ts'

export interface BenchdogHookDeps {
  flagEnv: FlagEnv
  owners: readonly string[]
  tracker?: Pick<Tracker, 'releaseFlag' | 'fileOps'>
  log: (line: string) => void
}

export interface BenchdogHookResult {
  /** The keys of the issues that moved to In release or Live. */
  moved: string[]
  /** The key of the new OPS issue, or null. */
  filed: string | null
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
  let entry: AuditEntryWire
  try {
    entry = readValue(AuditEntryValue, JSON.parse(body)).value as AuditEntryWire
  } catch {
    return null
  }
  const result: BenchdogHookResult = { moved: [], filed: null }
  const event = cycleEventOfAudit(entry, deps.flagEnv.KILN_FLAGS_ENVIRONMENT)
  const flag = entry.flag
  if (event && flag && deps.tracker) {
    const step = releaseStepOf(event)
    if (step) result.moved = (await deps.tracker.releaseFlag(flag, step, event.at)).moved
    if (event.kind === CycleEventKind.Halted)
      result.filed = await deps.tracker.fileOps(
        {
          kind: OpsKind.Halted,
          flag,
          title: `The rollout of ${flag} halted: ${entry.reason ?? 'a guard tripped'}`,
          dedupe: `benchdog/${entry.environment}/${flag}/${entry.at}`,
        },
        event.at,
        deps.owners,
      )
  }
  // The log names the entry and the keys, never the reason or the flag state.
  const moved = result.moved.join(', ') || 'none'
  deps.log(
    `benchdog hook ${entry.seq ?? '-'} ${entry.action} ${flag ?? '-'}: moved ${moved}, filed ${result.filed ?? 'none'}`,
  )
  return result
}
