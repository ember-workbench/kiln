// The parts of the server tests: a migrated PGlite, a fake fetch with recorded answers, and a
// fixed clock. No test calls the network.
import { readFileSync } from 'node:fs'
import type { PGlite } from '@electric-sql/pglite'
import { pgAuthzStore } from '@benchdog-ts/authz-drizzle'
import { drizzle } from 'drizzle-orm/pglite'
import { databaseOn, type KilnDatabase } from '@kiln/db'
import { newPGlite, pglitePool } from '../../packages/db/tests/pglite.ts'
import { readFlagEnv } from '@kiln/flags'
import { readServerEnv } from '../src/config.ts'
import { migrateServer } from '../src/migrate.ts'
import { teamGrant } from '../src/policy.ts'
import type { ServerDeps } from '../src/app.ts'

export const ORIGIN = 'https://joegaudet.com'
export const TOKEN = 'ghu_16C7e42F292c6912E7710c838347Ae178B4a'
export const T0 = Date.UTC(2026, 11, 6, 21, 0, 0)

/** GET /user of GitHub, the example of @octokit/openapi 24.0.0 (users/get-authenticated). */
export const USER = JSON.parse(
  readFileSync(new URL('./answers/user.json', import.meta.url), 'utf8'),
) as { login: string; node_id: string }

export const ENV = {
  KILN_DATABASE_URL: 'postgres://kiln:kiln@localhost:5432/kiln',
  KILN_ALLOWED_ORIGINS: `${ORIGIN}, kiln://app`,
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

// A PGlite takes seconds to start, so each test file starts one and empties it for each test.
let shared: PGlite | undefined

/** An empty PGlite, as Kysely and as the queryable of the Dovetail stores. */
export async function emptyDatabase(): Promise<{ db: KilnDatabase; pglite: PGlite }> {
  shared ??= newPGlite()
  await shared.exec('drop schema public cascade; create schema public;')
  // The pool of the test ends the PGlite at `db.destroy()`, so the tests do not destroy it.
  return { db: databaseOn(pglitePool(shared)), pglite: shared }
}

/** The grant store of Benchdog Authz on a PGlite, as the server makes it on its `pg` pool. */
export const grantStoreOn = (pglite: PGlite) => pgAuthzStore(drizzle({ client: pglite }))

/** A migrated PGlite. */
export async function migratedDatabase(): Promise<{ db: KilnDatabase; pglite: PGlite }> {
  const database = await emptyDatabase()
  await migrateServer(database.db, database.pglite)
  return database
}

/** The grant store of the PGlite of this test file. */
export const testGrants = () => {
  if (!shared) throw new Error('Start the database of the test first')
  return grantStoreOn(shared)
}

/**
 * Adds members to teams, as the member routes do: a row of `kiln_team_members` for the rooms,
 * and a grant of the role (the role of a grant is the one that the guards read).
 */
export async function addMembers(
  db: KilnDatabase,
  members: { team: string; login: string; role?: 'admin' | 'member' | 'guest' }[],
) {
  await db.insertInto('kiln_team_members').values(members).execute()
  for (const member of members)
    await testGrants().grant(teamGrant(member.team, member.login, member.role ?? 'member'))
}

export interface Sent {
  url: string
  headers: Record<string, string>
}

/** The deps of the server with a fake fetch that answers from a list. */
export function serverDeps(
  db: KilnDatabase,
  answers: (Response | Error)[],
  source: Record<string, string> = ENV,
) {
  const sent: Sent[] = []
  const logs: string[] = []
  let now = T0
  const deps: ServerDeps = {
    db,
    env: readServerEnv(source),
    flagEnv: readFlagEnv(source),
    grants: testGrants(),
    now: () => now,
    log: line => void logs.push(line),
    fetch: (async (input: string | URL | Request, init: RequestInit = {}) => {
      const headers: Record<string, string> = {}
      new Headers(init.headers).forEach((v, k) => (headers[k] = v))
      sent.push({ url: String(input), headers })
      const answer = answers.shift()
      if (!answer) throw new Error('no answer left')
      if (answer instanceof Error) throw answer
      return answer
    }) as typeof fetch,
  }
  return { deps, sent, logs, later: (ms: number) => void (now += ms) }
}

export function postSession(body: unknown, origin: string | null = ORIGIN) {
  return new Request('https://kiln-server.vercel.app/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}
