// The rows of the Benchdog Authz store on Kysely, for a migration only. A Kysely migration runs
// in a transaction, and Drizzle cannot join it. These are the queries of `pgAuthzStore`
// (`@benchdog-ts/authz-drizzle` 0.9.0, dist/index.js `rowsOf`) on the same tables. Since ADR 0013
// ("Kiln takes roles from GitHub org teams"), the server reads no grant of these tables.
import type { AuthzDatabase, AuthzRows } from '@benchdog-ts/authz-drizzle'
import type { Kysely } from 'kysely'

interface AuthzTables {
  benchdog_authz_grants: { id: string; subject: string; data: string }
  benchdog_authz_roles: { name: string; data: string }
  benchdog_authz_audit_entries: { seq: number; hash: string; at: Date; data: string }
}

/** The rows on a Kysely transaction. `transaction` runs in the transaction that is open. */
export function kyselyAuthzRows(trx: Kysely<unknown>): AuthzDatabase {
  const db = trx as unknown as Kysely<AuthzTables>
  const rows: AuthzRows = {
    lastAudit: async () =>
      (
        await db
          .selectFrom('benchdog_authz_audit_entries')
          .select('data')
          .orderBy('seq', 'desc')
          .limit(1)
          .executeTakeFirst()
      )?.data,
    insertAudit: async row =>
      void (await db.insertInto('benchdog_authz_audit_entries').values(row).execute()),
    audit: async () =>
      (
        await db.selectFrom('benchdog_authz_audit_entries').select('data').orderBy('seq').execute()
      ).map(row => row.data),
    hasGrant: async id =>
      (await db
        .selectFrom('benchdog_authz_grants')
        .select('id')
        .where('id', '=', id)
        .executeTakeFirst()) !== undefined,
    insertGrant: async row =>
      void (await db.insertInto('benchdog_authz_grants').values(row).execute()),
    deleteGrant: async id =>
      void (await db.deleteFrom('benchdog_authz_grants').where('id', '=', id).execute()),
    grants: async subject =>
      (
        await db
          .selectFrom('benchdog_authz_grants')
          .select('data')
          .$if(subject !== undefined, query => query.where('subject', '=', subject as string))
          .execute()
      ).map(row => row.data),
    role: async name =>
      (
        await db
          .selectFrom('benchdog_authz_roles')
          .select('data')
          .where('name', '=', name)
          .executeTakeFirst()
      )?.data,
    roles: async () => db.selectFrom('benchdog_authz_roles').select(['name', 'data']).execute(),
    putRole: async (name, data) =>
      void (await db
        .insertInto('benchdog_authz_roles')
        .values({ name, data })
        .onConflict(conflict => conflict.column('name').doUpdateSet({ data }))
        .execute()),
    deleteRole: async name =>
      void (await db.deleteFrom('benchdog_authz_roles').where('name', '=', name).execute()),
  }
  return { ...rows, transaction: fn => fn(rows) }
}
