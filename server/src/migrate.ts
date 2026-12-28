// The migrations of the server: the Kysely migrations of @kiln/db, the tables of the Dovetail
// stores and bus, then the Benchdog migrations. Run them on a session of their own (the
// migration URL of the config).
//
// The Benchdog migrations have a migrator of their own (the table `kiln_benchdog_migration`):
// the flag and metric tables of `@benchdog-ts/kysely`, the tables of Benchdog Authz
// (`AUTHZ_TABLES_SQL` of `@benchdog-ts/authz-drizzle`, with no drizzle-kit), and the copy of
// each member of a team into a grant (plan docs/plans/benchdog-iam.md, D2 and D3).
import { migrate, type PgQueryable } from '@dovetail-ts/server/postgres'
import { AUTHZ_TABLES_SQL, DrizzleAuthzStore } from '@benchdog-ts/authz-drizzle'
import { benchdogMigrations, metricMigrations } from '@benchdog-ts/kysely'
import { sql, type Kysely } from 'kysely'
import { Migrator, type Migration } from 'kysely/migration'
import { migrateToLatest, type KilnDatabase } from '@kiln/db'
import { kyselyAuthzRows } from './authz-rows.ts'
import { MIGRATION_AUDIT, OLD_GRANTS_AUDIT, teamGrant } from './policy.ts'

/** The Benchdog migrations, in name order. */
export const BENCHDOG_MIGRATIONS: Record<string, Migration> = {
  ...benchdogMigrations,
  ...metricMigrations,
  '2026_12_11_kiln_authz_tables': {
    async up(db) {
      for (const statement of AUTHZ_TABLES_SQL.pg) await sql.raw(statement).execute(db)
    },
    async down(db) {
      for (const table of [
        'benchdog_authz_audit_entries',
        'benchdog_authz_roles',
        'benchdog_authz_grants',
      ])
        await db.schema.dropTable(table).ifExists().execute()
    },
  },
  // The copy of the roles of `kiln_team_members` into grants (D3). The migration
  // `2026_12_28_kiln_revoke_old_grants` revokes them. This one stays for its history.
  '2026_12_11_kiln_team_member_grants': {
    async up(db) {
      const members = await (db as KilnDatabase)
        .selectFrom('kiln_team_members')
        .select(['team', 'login', 'role'])
        .orderBy('team')
        .orderBy('login')
        .execute()
      // The migration runs in one transaction: the store writes its rows and its audit chain
      // in that transaction, so a failed copy leaves no grant.
      const store = new DrizzleAuthzStore(kyselyAuthzRows(db))
      for (const member of members)
        await store.grant(teamGrant(member.team, member.login, member.role), MIGRATION_AUDIT)
    },
    // The grants stay: the down of the authz tables removes them.
    async down() {},
  },
  // KILN_ROLES=benchdog reads the grants again. Each grant of now is older than ADR 0014 (the copy
  // of the team members, and KILN_OWNERS), so it must not become active.
  '2026_12_28_kiln_revoke_old_grants': {
    async up(db) {
      const store = new DrizzleAuthzStore(kyselyAuthzRows(db))
      for (const grant of await store.list()) await store.revoke(grant, OLD_GRANTS_AUDIT)
    },
    // A revoked grant does not come back: the audit entry has it.
    async down() {},
  },
}

/** The migrator of the Benchdog tables. */
export function benchdogMigrator<DB>(db: Kysely<DB>): Migrator {
  return new Migrator({
    db,
    provider: { getMigrations: async () => BENCHDOG_MIGRATIONS },
    migrationTableName: 'kiln_benchdog_migration',
    migrationLockTableName: 'kiln_benchdog_migration_lock',
  })
}

/**
 * Gives the names of the Kiln and Benchdog migrations that ran. The Dovetail tables use
 * `if not exists`.
 */
export async function migrateServer(db: KilnDatabase, dovetail: PgQueryable): Promise<string[]> {
  const ran = await migrateToLatest(db)
  await migrate(dovetail)
  const { error, results = [] } = await benchdogMigrator(db).migrateToLatest()
  if (error) throw error
  return [
    ...ran,
    ...results.filter(result => result.status === 'Success').map(result => result.migrationName),
  ]
}
