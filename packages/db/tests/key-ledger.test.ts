import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from 'kysely'
import { NO_MIGRATIONS } from 'kysely/migration'
import { describeLedger } from '@kiln/tracker/testing'
import {
  MIGRATIONS,
  PostgresKeyLedger,
  createDatabase,
  databaseConfig,
  databaseOn,
  migrateToLatest,
  migrator,
  type KilnDatabase,
} from '@kiln/db'
import { newPGlite, pglitePool } from './pglite.ts'

const T0 = Date.UTC(2026, 11, 6)

/** The key tables of a database, in order. */
async function keyTables(db: KilnDatabase) {
  const { rows } = await sql<{ name: string }>`
    select table_name as name from information_schema.tables
    where table_schema = 'public' and table_name like 'key_%' order by table_name`.execute(db)
  return rows.map(row => row.name)
}

describe('the migrations (WI-34)', () => {
  let db: KilnDatabase
  // A PGlite takes seconds to start when other test files start one too.
  beforeAll(async () => {
    const pglite = newPGlite()
    await pglite.waitReady
    db = databaseOn(pglitePool(pglite))
  }, 30_000)
  afterAll(() => db.destroy())

  it('make the tables of the key ledger once', async () => {
    expect(await migrateToLatest(db)).toEqual(Object.keys(MIGRATIONS))
    expect(await migrateToLatest(db)).toEqual([])
    expect(await keyTables(db)).toEqual([
      'key_aliases',
      'key_issues',
      'key_numbers',
      'key_prefixes',
      'key_teams',
      'key_workspaces',
    ])
  })

  it('keep their own table of migrations, apart from Benchdog', async () => {
    const { rows } = await sql<{ name: string }>`select name from kiln_migration`.execute(db)

    expect(rows.map(row => row.name)).toEqual(Object.keys(MIGRATIONS))
  })

  it('go down to no table', async () => {
    const { error } = await migrator(db).migrateTo(NO_MIGRATIONS)

    expect(error).toBeUndefined()
    expect(await keyTables(db)).toEqual([])
  })
})

describe('the key ledger on PGlite (WI-34)', () => {
  let db: KilnDatabase
  beforeAll(async () => {
    db = databaseOn(pglitePool(newPGlite()))
    await migrateToLatest(db)
  }, 30_000)
  afterAll(() => db.destroy())

  // Each test gets a workspace of its own, so the tests share the tables.
  describeLedger('PostgresKeyLedger on PGlite', () => new PostgresKeyLedger(db, randomUUID()))

  it('keeps the keys of each workspace apart', async () => {
    const one = new PostgresKeyLedger(db, randomUUID())
    const two = new PostgresKeyLedger(db, randomUUID())
    await one.createTeam('team-kln', 'KLN')
    await two.createTeam('team-kln', 'KLN')
    await one.assign('team-kln', [{ id: 'a', createdAt: T0 }])

    expect(await two.assign('team-kln', [{ id: 'a', createdAt: T0 }])).toEqual({
      ok: true,
      value: [{ issue: 'a', key: 'KLN-1', fresh: true }],
    })
    expect(await one.resolve('KLN-1')).toEqual({ issue: 'a', key: 'KLN-1', alias: false })
  })

  it('finds no issue for a number that is too large for Postgres', async () => {
    const ledger = new PostgresKeyLedger(db, randomUUID())
    await ledger.createTeam('team-kln', 'KLN')

    expect(await ledger.resolve('KLN-2147483647')).toBeNull()
    expect(await ledger.resolve('KLN-2147483648')).toBeNull()
    expect(await ledger.resolve('KLN-99999999999999999999999')).toBeNull()
  })
})

// The same tests on a Postgres server, with a real pool of 10 connections: the row locks and the
// retry of the ledger run here. CI sets the URL to its Postgres service.
const url = process.env.KILN_TEST_DATABASE_URL
describe.skipIf(!url)('the key ledger on a Postgres server (WI-34)', () => {
  let db: KilnDatabase
  beforeAll(async () => {
    const config = databaseConfig({ KILN_DATABASE_URL: url })
    const migrations = createDatabase(config, { migrations: true })
    await migrateToLatest(migrations)
    await migrations.destroy()
    db = createDatabase(config)
  })
  afterAll(() => db?.destroy())

  describeLedger('PostgresKeyLedger on Postgres', () => new PostgresKeyLedger(db, randomUUID()))
})
