// The migration check of the gate (Kiln Tracker WI-4): the step `migrations` runs this file
// before the build. Each migration of the server runs on an empty PGlite, runs once, and goes
// down and up again. The Dovetail tables come from `migrate` of `@dovetail-ts/server/postgres`.
import type { PGlite } from '@electric-sql/pglite'
import { PostgresDocPersistence } from '@dovetail-ts/server/postgres'
import { sql } from 'kysely'
import { NO_MIGRATIONS } from 'kysely/migration'
import { beforeEach, describe, expect, it } from 'vitest'
import { verifyAuthzAuditChain } from '@benchdog-ts/authz'
import { MIGRATIONS, migrateToLatest, migrator, type KilnDatabase } from '@kiln/db'
import { BENCHDOG_MIGRATIONS, benchdogMigrator, migrateServer } from '../src/migrate.ts'
import { emptyDatabase, grantStoreOn } from './support.ts'

const ALL = [...Object.keys(MIGRATIONS), ...Object.keys(BENCHDOG_MIGRATIONS)]

async function tables(db: KilnDatabase) {
  const { rows } = await sql<{ name: string }>`
    select table_name as name from information_schema.tables
    where table_schema = 'public' order by table_name`.execute(db)
  return rows.map(row => row.name)
}

describe('the migrations of the server', () => {
  let pglite: PGlite
  let db: KilnDatabase
  beforeEach(async () => {
    ;({ db, pglite } = await emptyDatabase())
  }, 30_000)

  it('run each migration on an empty database, then none on the second start', async () => {
    expect(await migrateServer(db, pglite)).toEqual(ALL)
    expect(await migrateServer(db, pglite)).toEqual([])
    expect(await tables(db)).toEqual([
      'benchdog_audit_entries',
      'benchdog_authz_audit_entries',
      'benchdog_authz_grants',
      'benchdog_authz_roles',
      'benchdog_flags',
      'benchdog_guards',
      'benchdog_metrics',
      'benchdog_segments',
      'dovetail_bus',
      'dovetail_doc_updates',
      'dovetail_docs',
      'dovetail_notifications',
      'key_aliases',
      'key_issues',
      'key_numbers',
      'key_prefixes',
      'key_teams',
      'key_workspaces',
      'kiln_agent_tokens',
      'kiln_benchdog_migration',
      'kiln_benchdog_migration_lock',
      'kiln_flag_snapshots',
      'kiln_linear_links',
      'kiln_migration',
      'kiln_migration_lock',
      'kiln_room_tokens',
      'kiln_sessions',
      'kiln_team_liveries',
      'kiln_team_members',
      'kiln_webhook_deliveries',
      'kiln_webhooks',
      'tracker_issue_search',
      'tracker_issues',
      'tracker_relations',
      'tracker_state_changes',
      'tracker_teams',
    ])
  })

  it('go down to no migration, and up again', async () => {
    await migrateServer(db, pglite)
    const { error } = await migrator(db).migrateTo(NO_MIGRATIONS)
    expect(error).toBeUndefined()
    expect(
      (await tables(db)).filter(name => name.startsWith('key_') || name.startsWith('kiln_s')),
    ).toEqual([])
    expect(await tables(db)).not.toContain('kiln_team_members')
    expect(await tables(db)).not.toContain('kiln_flag_snapshots')
    expect(await tables(db)).not.toContain('kiln_linear_links')
    expect(await tables(db)).not.toContain('kiln_agent_tokens')
    expect(await tables(db)).not.toContain('kiln_team_liveries')
    expect(await tables(db)).not.toContain('kiln_room_tokens')
    expect((await tables(db)).filter(name => name.startsWith('tracker_'))).toEqual([])
    // The Benchdog tables have a migrator of their own: they stay.
    expect(await migrateServer(db, pglite)).toEqual(Object.keys(MIGRATIONS))
  })

  it('copy each member of a team into a grant of Benchdog Authz, once', async () => {
    await migrateToLatest(db)
    await db
      .insertInto('kiln_team_members')
      .values([
        { team: 'KLN', login: 'ana', role: 'admin' },
        { team: 'KLN', login: 'bo', role: 'member' },
        { team: 'ENG', login: 'bo', role: 'guest' },
      ])
      .execute()
    const copied = await benchdogMigrator(db).migrateTo('2026_12_11_kiln_team_member_grants')
    expect(copied.error).toBeUndefined()
    const store = grantStoreOn(pglite)
    const sorted = (await store.list()).sort((a, b) =>
      `${a.subject}${a.tenant}`.localeCompare(`${b.subject}${b.tenant}`),
    )
    expect(sorted).toEqual([
      { subject: 'ana', role: 'team-admin', effect: 'allow', tenant: 'KLN' },
      { subject: 'bo', role: 'team-guest', effect: 'allow', tenant: 'ENG' },
      { subject: 'bo', role: 'team-member', effect: 'allow', tenant: 'KLN' },
    ])
    const audit = await store.auditLog()
    expect(audit.map(entry => [entry.action, entry.actor.id, entry.source])).toEqual([
      ['authz.grant.create', 'kiln:migration', 'code'],
      ['authz.grant.create', 'kiln:migration', 'code'],
      ['authz.grant.create', 'kiln:migration', 'code'],
    ])
    expect((await verifyAuthzAuditChain(audit)).valid).toBe(true)
  })

  it('revoke each old grant with an audit entry, and keep each grant of after that', async () => {
    await migrateToLatest(db)
    await db
      .insertInto('kiln_team_members')
      .values({ team: 'KLN', login: 'ana', role: 'admin' })
      .execute()
    await benchdogMigrator(db).migrateTo('2026_12_11_kiln_team_member_grants')
    const store = grantStoreOn(pglite)
    // A grant of the old KILN_OWNERS, as the server of before ADR 0014 wrote it.
    await store.grant({ subject: 'mallory', role: 'owner' })
    await migrateServer(db, pglite)
    expect(await store.list()).toEqual([])
    const audit = await store.auditLog()
    expect(audit.slice(2).map(entry => [entry.action, entry.actor.id])).toEqual([
      ['authz.grant.delete', 'kiln:migration'],
      ['authz.grant.delete', 'kiln:migration'],
    ])
    expect((await verifyAuthzAuditChain(audit)).valid).toBe(true)
    // A second start copies nothing and revokes nothing: the migrations ran.
    await store.grant({ subject: 'bo', role: 'team-member' })
    expect(await migrateServer(db, pglite)).toEqual([])
    expect((await store.list()).map(grant => grant.subject)).toEqual(['bo'])
  })

  it('give the Dovetail stores their tables', async () => {
    await migrateServer(db, pglite)
    const docs = new PostgresDocPersistence(pglite)
    await docs.append('team:KLN', 'issues', 'AAE=')
    expect(await docs.load('team:KLN', 'issues')).toEqual(['AAE='])
  })
})
