// The start of the migrate command (src/migrate-command.ts). The script `migrate` of
// @kiln/server bundles this file with esbuild and runs it:
//
//   KILN_DATABASE_URL=... pnpm --filter @kiln/server migrate
//
// It reads the KILN_DATABASE_* keys only, as `databaseConfig` of @kiln/db names them.
import pg from 'pg'
import { databaseOn, poolConfig } from '@kiln/db'
import { migrateCommand } from './migrate-command.ts'

try {
  await migrateCommand(process.env, {
    open: async config => {
      const pool = new pg.Pool(poolConfig(config, { migrations: true }))
      return { db: databaseOn(pool), dovetail: pool, end: () => pool.end() }
    },
    log: line => console.log(line),
  })
} catch (error) {
  console.error(`kiln migrate: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
