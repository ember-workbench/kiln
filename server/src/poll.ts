// GET /cron/flags: a Vercel cron job polls each polled flag source (Kiln Tracker WI-6). Vercel
// sends the CRON_SECRET of the project as a bearer token
// (https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs).
import { timingSafeEqual } from 'node:crypto'
import { FlagSourceKind, SnapshotHistory, configuredSources } from '@kiln/flags'
import type { KilnDatabase } from '@kiln/db'
import { isPolled, polledSource, type SourceDeps } from './sources.ts'

export interface PollDeps extends SourceDeps {
  db: KilnDatabase
}

/** True when the header is `Bearer <CRON_SECRET>`. With no secret, no request passes. */
export function cronAllowed(header: string | undefined, secret: string | undefined): boolean {
  if (!secret || !header) return false
  const given = Buffer.from(header)
  const expected = Buffer.from(`Bearer ${secret}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

/**
 * Polls each polled source, and saves its history. The row stays locked from the read to the
 * write, so two instances that poll at the same time do not lose a change.
 */
export async function pollFlags(deps: PollDeps): Promise<{ polled: string[]; failed: string[] }> {
  const polled: string[] = []
  const failed: string[] = []
  for (const kind of configuredSources(deps.flagEnv).filter(isPolled)) {
    try {
      await deps.db.transaction().execute(async trx => {
        const row = await trx
          .selectFrom('kiln_flag_snapshots')
          .select('history')
          .where('source', '=', kind.value)
          .forUpdate()
          .executeTakeFirst()
        const history = row
          ? SnapshotHistory.fromJSON(row.history as never)
          : new SnapshotHistory(kind)
        await polledSource(kind, deps, history).poll()
        const values = {
          source: kind.value,
          history: JSON.stringify(history.toJSON()),
          polled_at: new Date(deps.now()),
        }
        await trx
          .insertInto('kiln_flag_snapshots')
          .values(values)
          .onConflict(conflict =>
            conflict
              .column('source')
              .doUpdateSet({ history: values.history, polled_at: values.polled_at }),
          )
          .execute()
      })
      polled.push(kind.value)
    } catch {
      failed.push(kind.value)
    }
  }
  return { polled, failed }
}

/** The saved history and the time of the last poll of each polled source. */
export async function savedHistories(
  db: KilnDatabase,
): Promise<Map<FlagSourceKind, { history: SnapshotHistory; polledAt: Date }>> {
  const rows = await db.selectFrom('kiln_flag_snapshots').selectAll().execute()
  const saved = new Map<FlagSourceKind, { history: SnapshotHistory; polledAt: Date }>()
  for (const row of rows) {
    const kind = FlagSourceKind.valueFor(row.source)
    if (kind)
      saved.set(kind, {
        history: SnapshotHistory.fromJSON(row.history as never),
        polledAt: row.polled_at,
      })
  }
  return saved
}
