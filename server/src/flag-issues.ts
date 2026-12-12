// The cron job of the flags also moves issues and files OPS issues (Kiln Tracker FR-19, FR-20,
// WI-18). It reads each flag source through @kiln/flags, so a read-only provider such as Waffle
// moves issues too. It also reads the audit log of Benchdog: a delivery of the sink that failed
// still moves the issues at the next run. Only the hook files the halts.
import { benchdogSource, FlagSourceKind, FlagStatus, withBake, type FlagHistory } from '@kiln/flags'
import { CycleEventKind } from '@kiln/tracker'
import { OpsKind, ReleaseStep, releaseStepOf } from '@kiln/tracker-docs'
import { BenchdogError } from './benchdog.ts'
import { benchdogOf, operateAnswer, type OperateDeps } from './operate.ts'
import { savedHistories } from './poll.ts'
import type { Tracker } from './tracker.ts'

/**
 * The flag history of each flag at each source: the audit log of Benchdog first, then the saved
 * history of each polled source, in the order of `FlagSourceKind`. When Benchdog does not
 * answer, the other sources still count, and the next read tries again.
 */
export async function flagHistories(
  deps: Pick<OperateDeps, 'db' | 'flagEnv' | 'fetch'>,
): Promise<FlagHistory[]> {
  const histories: FlagHistory[] = []
  const benchdog = benchdogOf(deps)
  const environment = deps.flagEnv.KILN_FLAGS_ENVIRONMENT
  if (benchdog)
    try {
      const audit = () => benchdog.audit(environment)
      histories.push(...(await benchdogSource({ audit, environment }).histories()))
    } catch (error) {
      if (!(error instanceof BenchdogError)) throw error
    }
  const saved = await savedHistories(deps.db)
  for (const kind of FlagSourceKind.values as FlagSourceKind[])
    histories.push(...(saved.get(kind)?.history.histories() ?? []))
  return histories
}

/**
 * Moves the merged issues of each polled flag to In release at its first step over 0%, and to
 * Live after 24 hours at 100%. Files an OPS issue for each stale flag of Operate. A move only
 * goes forward and an OPS issue has a fixed ID, so each run of the cron job can send them again.
 */
export async function syncFlagIssues(
  deps: OperateDeps,
  tracker: Pick<Tracker, 'releaseFlag' | 'fileOps'>,
): Promise<{ moved: string[]; filed: string[] }> {
  const moved: string[] = []
  const filed: string[] = []
  const now = deps.now()
  for (const flag of await flagHistories(deps)) {
    const events = withBake(flag.events, { now })
    const release = events.find(event => releaseStepOf(event) === ReleaseStep.Release)
    const live = events.find(event => event.kind === CycleEventKind.Completed)
    if (release)
      moved.push(...(await tracker.releaseFlag(flag.key, ReleaseStep.Release, release.at)).moved)
    if (live) moved.push(...(await tracker.releaseFlag(flag.key, ReleaseStep.Live, live.at)).moved)
  }
  const { flags } = await operateAnswer(deps)
  for (const flag of flags.filter(flag => flag.status === FlagStatus.Stale.value)) {
    const key = await tracker.fileOps(
      {
        kind: OpsKind.Stale,
        flag: flag.key,
        title: `Remove the flag ${flag.key}`,
        dedupe: `stale/${flag.source}/${flag.key}`,
      },
      now,
      deps.owners,
    )
    if (key) filed.push(key)
  }
  return { moved, filed }
}
