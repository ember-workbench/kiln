// A pool of node-postgres in front of one PGlite: Postgres in WebAssembly, in the process of the
// test. So the gate runs the SQL of the key ledger on real Postgres with no server (WI-34). PGlite
// has one session, so the pool lends it to one client at a time, and a transaction never shares
// it. The concurrency of a real pool runs only on a Postgres server (KILN_TEST_DATABASE_URL).
import { PGlite } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import type { PostgresPool, PostgresPoolClient, PostgresQueryResult } from 'kysely'

export function pglitePool(pglite: PGlite): PostgresPool {
  let queue = Promise.resolve()
  return {
    options: {},
    async connect() {
      let release = () => {}
      const turn = new Promise<void>(resolve => (release = resolve))
      const before = queue
      queue = before.then(() => turn)
      await before
      const client = {
        async query(sql: string, parameters: readonly unknown[]) {
          const result = await pglite.query<Record<string, unknown>>(sql, [...parameters])
          return {
            command: result.command,
            rowCount: result.affectedRows ?? result.rows.length,
            rows: result.rows,
          } as PostgresQueryResult<unknown>
        },
        release,
      }
      return client as unknown as PostgresPoolClient
    },
    async end() {
      await pglite.close()
    },
  }
}

/** A PGlite with the extensions that the migrations need: pg_trgm for the issue search (WI-21). */
export const newPGlite = () => new PGlite({ extensions: { pg_trgm } })
