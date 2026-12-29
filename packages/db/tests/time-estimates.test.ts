// The migration of the time-estimates plan (2026-12-14): an estimate is in days, so the scale of
// points goes, and the projection forgets the old estimates in points.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from 'kysely'
import { databaseOn, migrator, type KilnDatabase } from '@kiln/db'
import { newPGlite, pglitePool } from './pglite.ts'

describe('the migration to estimates in days', () => {
  let db: KilnDatabase
  beforeAll(async () => {
    const pglite = newPGlite()
    await pglite.waitReady
    db = databaseOn(pglitePool(pglite))
  }, 30_000)
  afterAll(() => db.destroy())

  it('removes the scale of the teams and the old estimates in points', async () => {
    await migrator(db).migrateTo('2026-12-08-01-team-livery')
    await sql`insert into tracker_teams (workspace, team, key, name, scale, workflow, projected_at)
      values ('w', 't', 'KLN', 'Kiln', '[1,2,3]', '[]', now())`.execute(db)
    await sql`insert into tracker_issues (workspace, team, issue, title, state, priority,
      estimate_min, estimate_median, estimate_max, labels, rank, created_at, created_by)
      values ('w', 't', 'i', 'A', 'todo', 'none', 3, 5, 8, '[]', 'a', now(), 'ana')`.execute(db)

    const { error, results } = await migrator(db).migrateTo('2026-12-14-01-time-estimates')
    expect(error).toBeUndefined()
    expect(results?.map(result => [result.migrationName, result.status])).toEqual([
      ['2026-12-14-01-time-estimates', 'Success'],
    ])

    const { rows: columns } = await sql<{ name: string }>`
      select column_name as name from information_schema.columns
      where table_name = 'tracker_teams'`.execute(db)
    expect(columns.map(column => column.name)).not.toContain('scale')
    const issue = await db.selectFrom('tracker_issues').selectAll().executeTakeFirstOrThrow()
    expect([issue.estimate_min, issue.estimate_median, issue.estimate_max]).toEqual([
      null,
      null,
      null,
    ])
  })
})
