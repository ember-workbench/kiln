// The start of the server on a Vercel instance. Each part starts once for each instance: the
// settings, the migrations and the pool first, then the routes or the rooms. Only the function
// of the rooms opens the LISTEN of the bus. Spike FW-1 checks this on Vercel with Neon.
import { pgListener, PostgresDocPersistence, PostgresServerBus } from '@dovetail-ts/server/postgres'
import type { DovetailServer } from '@dovetail-ts/server'
import { pgAuthzStore } from '@benchdog-ts/authz-drizzle'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { Hono } from 'hono'
import pg from 'pg'
import { databaseConfig, databaseOn, poolConfig, type KilnDatabase } from '@kiln/db'
import { readFlagEnv } from '@kiln/flags'
import type { AccessStore } from './access-store.ts'
import { createApp } from './app.ts'
import { readServerEnv, type ServerEnv } from './config.ts'
import { appCredentials } from './github.ts'
import { installationTokens } from './github-app.ts'
import { migrateServer } from './migrate.ts'
import { orgRoles, rolesSource, type GrantSource, type OrgRoles } from './org-roles.ts'
import { createRooms } from './rooms.ts'
import type { KilnUser } from './sessions.ts'
import { logError, logLine } from './telemetry.ts'
import { Tracker } from './tracker.ts'
import { deliverWebhooks } from './webhooks.ts'

type Source = Record<string, string | undefined>

interface Database {
  env: ServerEnv
  db: KilnDatabase
  pool: pg.Pool
  /** The config of a session of its own: the migrations and the LISTEN. */
  direct: pg.PoolConfig
  /** The GitHub org: its teams and its members, with one cache for each instance. */
  org: OrgRoles
  /** The roles from the source of KILN_ROLES. */
  grants: GrantSource
  /** The grants for the Access pages, only with KILN_ROLES=benchdog. */
  accessStore?: AccessStore
}

/** Runs `start` once. A start that fails runs again at the next call. */
export function once<T>(start: (source: Source) => Promise<T>): (source?: Source) => Promise<T> {
  let started: Promise<T> | undefined
  return (source = process.env) =>
    (started ??= start(source).catch((error: unknown) => {
      started = undefined
      throw error
    }))
}

/**
 * The roles from the teams of the GitHub org (ADR "Kiln takes roles from GitHub org teams"), with
 * an installation token of the Kiln GitHub App (Members: read). With no App ID or no key, each
 * lookup fails, so nobody has a role (fail closed).
 */
export function orgRolesOf(env: ServerEnv, fetch: typeof globalThis.fetch): OrgRoles {
  const now = () => Date.now()
  return orgRoles({
    org: env.KILN_GITHUB_ORG,
    kilnPrefix: env.KILN_TEAM_PREFIX,
    benchdogPrefix: env.KILN_BENCHDOG_TEAM_PREFIX,
    apiUrl: env.KILN_GITHUB_API_URL,
    fetch,
    now,
    token: installationTokens({
      appId: env.KILN_APP_ID,
      privateKey: env.KILN_PRIVATE_KEY,
      org: env.KILN_GITHUB_ORG,
      apiUrl: env.KILN_GITHUB_API_URL,
      fetch,
      now,
    }),
  })
}

const startDatabase = once(async (source): Promise<Database> => {
  const env = readServerEnv(source)
  const config = databaseConfig(env)
  // The migrations and the LISTEN need a session: the direct URL, never a pooler in
  // transaction mode (Dovetail ADR 0028, and DEC-16 of the tracker PRD).
  const direct = poolConfig(config, { migrations: true })
  const migrations = new pg.Pool(direct)
  try {
    await migrateServer(databaseOn(migrations), migrations)
  } finally {
    await migrations.end()
  }
  const pool = new pg.Pool(poolConfig(config))
  pool.on('error', error => logError(`kiln server: an idle connection failed: ${error.message}`))
  const org = orgRolesOf(env, (input, init) => globalThis.fetch(input, init))
  const store = pgAuthzStore(drizzle({ client: pool }))
  const grants = rolesSource(env.KILN_ROLES, org, store)
  const accessStore = env.KILN_ROLES === 'benchdog' ? { accessStore: { store, org } } : {}
  return { env, db: databaseOn(pool), pool, direct, org, grants, ...accessStore }
})

/** The HTTP routes of this instance: GET /health, POST /session, the flags and Operate. */
export const startServer = once(async (source): Promise<Hono> => {
  const { env, db, pool, org, grants, accessStore } = await startDatabase(source)
  // Each sign-in says it too, but a server with no sign-in yet says nothing.
  appCredentials({ env, log: logLine }, 'kiln server')
  const flagEnv = readFlagEnv(source)
  // Waffle by SQL: a read-only role on the database of the Django app (the guide, Flag sources).
  const waffle = flagEnv.KILN_WAFFLE_DATABASE_URL
    ? new pg.Pool({ connectionString: flagEnv.KILN_WAFFLE_DATABASE_URL, max: 1 })
    : null
  return createApp({
    db,
    env,
    flagEnv,
    ...(waffle ? { waffleQuery: async (sql: string) => (await waffle.query(sql)).rows } : {}),
    grants,
    ...(accessStore ? { accessStore } : {}),
    isMember: org.isMember,
    fetch: (input, init) => globalThis.fetch(input, init),
    tracker: await publishingTracker(env, db, pool, grants),
    now: () => Date.now(),
    log: logLine,
  })
})

/**
 * The tracker of an HTTP function, for the moves of the GitHub hook (FR-15). Its bus only
 * publishes: only `startRooms` opens the LISTEN, and the rooms relay each move to the clients.
 */
/** The webhooks out of each pass (FR-29), with the fetch of Node. */
const webhooksOf = (env: ServerEnv, db: KilnDatabase) =>
  deliverWebhooks({
    db,
    fetch: (input, init) => globalThis.fetch(input, init),
    key: env.KILN_WEBHOOK_KEY,
    log: logLine,
  })

async function publishingTracker(
  env: ServerEnv,
  db: KilnDatabase,
  pool: pg.Pool,
  grants: GrantSource,
): Promise<Tracker> {
  const bus = await PostgresServerBus.open({
    db: pool,
    listener: { listen: async () => async () => {} },
  })
  return new Tracker({
    db,
    docs: new PostgresDocPersistence(pool),
    bus,
    now: () => Date.now(),
    log: logLine,
    afterPass: webhooksOf(env, db),
    grants,
  })
}

/** The Dovetail rooms of this instance, with the Postgres bus. */
export const startRooms = once(async (source): Promise<DovetailServer<KilnUser>> => {
  const { env, db, pool, direct, grants } = await startDatabase(source)
  const listener = pgListener(async () => {
    const client = new pg.Client(direct)
    await client.connect()
    return client
  })
  const rooms = await createRooms({
    db,
    stores: pool,
    listener,
    now: () => Date.now(),
    log: logLine,
    afterPass: webhooksOf(env, db),
    grants,
  })
  return rooms.server
})
