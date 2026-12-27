// The migrate command: `pnpm --filter @kiln/server migrate` runs the migrations of the server
// (`migrateServer`) as a deploy step of their own, before the new code starts (the step
// `migrate` of `pnpm ship server`). The server still runs them at each start, and a run with no
// new migration changes nothing. The command uses the migration URL of the config: never a
// pooler in transaction mode (Dovetail ADR 0028, and DEC-16 of the tracker PRD).
import type { PgQueryable } from '@dovetail-ts/server/postgres'
import { databaseConfig, type DatabaseConfig, type DatabaseEnv, type KilnDatabase } from '@kiln/db'
import { migrateServer } from './migrate.ts'

/** One session on the migration URL. `end` closes it. */
export interface MigrationSession {
  db: KilnDatabase
  dovetail: PgQueryable
  end(): Promise<void>
}

export interface MigrateDeps {
  open(config: DatabaseConfig): Promise<MigrationSession>
  /** Gets the names of the migrations, never a URL. */
  log(line: string): void
}

/** Runs the migrations of the server and gives the names of the migrations that ran. */
export async function migrateCommand(env: DatabaseEnv, deps: MigrateDeps): Promise<string[]> {
  const config = databaseConfig(env)
  const session = await deps.open(config)
  try {
    const ran = await migrateServer(session.db, session.dovetail)
    deps.log(
      ran.length
        ? `kiln migrate: ${ran.length} migrations ran`
        : 'kiln migrate: no migration to run',
    )
    for (const name of ran) deps.log(`  ${name}`)
    return ran
  } finally {
    await session.end()
  }
}
