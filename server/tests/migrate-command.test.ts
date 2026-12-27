// The migrate command (`pnpm --filter @kiln/server migrate`): the migrations of the server as a
// deploy step of their own (the step `migrate` of `pnpm ship server`). The server also runs them
// at each start, so a second run must change nothing.
import { describe, expect, it } from 'vitest'
import { DatabaseConfigError, type DatabaseConfig } from '@kiln/db'
import { migrateCommand } from '../src/migrate-command.ts'
import { BENCHDOG_MIGRATIONS } from '../src/migrate.ts'
import { emptyDatabase } from './support.ts'

const URLS = {
  KILN_DATABASE_URL: 'postgres://kiln:secret@db.example.com:6543/kiln?sslmode=require',
  KILN_DATABASE_DIRECT_URL: 'postgres://kiln:secret@db.example.com:5432/kiln?sslmode=require',
}

describe('the migrate command', () => {
  it('runs the migrations on the migration URL, then none on the second run', async () => {
    const { db, pglite } = await emptyDatabase()
    const opened: DatabaseConfig[] = []
    const lines: string[] = []
    let ended = 0
    const deps = {
      open: async (config: DatabaseConfig) => {
        opened.push(config)
        return { db, dovetail: pglite, end: async () => void ended++ }
      },
      log: (line: string) => lines.push(line),
    }

    const ran = await migrateCommand(URLS, deps)
    expect(ran).toContain(Object.keys(BENCHDOG_MIGRATIONS).at(-1))
    expect(opened[0]!.migrationUrl).toBe('postgres://kiln:secret@db.example.com:5432/kiln')
    expect(lines[0]).toBe(`kiln migrate: ${ran.length} migrations ran`)
    expect(lines.slice(1)).toEqual(ran.map(name => `  ${name}`))

    lines.length = 0
    expect(await migrateCommand(URLS, deps)).toEqual([])
    expect(lines).toEqual(['kiln migrate: no migration to run'])
    expect(ended).toBe(2)
  }, 30_000)

  it('stops before it opens a session when the database URL is missing', async () => {
    let opened = false
    const deps = {
      open: async () => {
        opened = true
        throw new Error('no session')
      },
      log: () => {},
    }
    await expect(migrateCommand({}, deps)).rejects.toBeInstanceOf(DatabaseConfigError)
    expect(opened).toBe(false)
  })

  it('never writes a database URL to the log', async () => {
    const { db, pglite } = await emptyDatabase()
    const lines: string[] = []
    await migrateCommand(URLS, {
      open: async () => ({ db, dovetail: pglite, end: async () => {} }),
      log: line => lines.push(line),
    })
    expect(lines.join('\n')).not.toMatch(/secret|postgres:/)
  }, 30_000)
})
