// Benchdog: the audit log gives each step, halt, kill and `rollout.completed` from the creation of
// the flag. The tracker engine reads each entry (`cycleEventOfAudit`).
import { cycleEventOfAudit, type AuditEntryLike, type CycleEvent } from '@kiln/tracker'
import { FlagSourceKind, type FlagHistory, type FlagSource } from './source.ts'

export interface BenchdogSourceOptions {
  /** The entries of the audit log, from the admin API of Benchdog. */
  audit: () => Promise<AuditEntryLike[]>
  environment?: string
}

export function benchdogSource(options: BenchdogSourceOptions): FlagSource {
  return {
    kind: FlagSourceKind.Benchdog,
    async histories(): Promise<FlagHistory[]> {
      const flags = new Map<string, CycleEvent[]>()
      for (const entry of await options.audit()) {
        const event = cycleEventOfAudit(entry, options.environment)
        if (!event || !entry.flag) continue
        flags.set(entry.flag, [...(flags.get(entry.flag) ?? []), event])
      }
      return [...flags].map(([key, events]) => ({
        key,
        source: FlagSourceKind.Benchdog,
        fromStart: true,
        events: events.sort((a, b) => a.at - b.at),
      }))
    },
  }
}
