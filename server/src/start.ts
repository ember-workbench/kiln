// The start of the server on a Vercel instance. Each part starts once for each instance: the
// settings, the migrations and the pool first, then the routes or the rooms. Only the function
// of the rooms opens the LISTEN of the bus. Spike FW-1 checks this on Vercel with Neon.
import { pgListener, PostgresDocPersistence, PostgresServerBus } from '@dovetail-ts/server/postgres'
import type { DovetailServer } from '@dovetail-ts/server'
import type { Hono } from 'hono'
import pg from 'pg'
import { pgAuthzStore } from '@benchdog-ts/authz-drizzle'
import { drizzle } from 'drizzle-orm/node-postgres'
import { databaseConfig, databaseOn, poolConfig, type KilnDatabase } from '@kiln/db'
import { readFlagEnv } from '@kiln/flags'
import { createApp } from './app.ts'
import { readServerEnv, type ServerEnv } from './config.ts'
import { migrateServer } from './migrate.ts'
import { createRooms } from './rooms.ts'
import type { KilnUser } from './sessions.ts'
import { Tracker } from './tracker.ts'
import { deliverWebhooks } from './webhooks.ts'

type Source = Record<string, string | undefined>

interface Database {
  env: ServerEnv
  db: KilnDatabase
  pool: pg.Pool
  /** The config of a session of its own: the migrations and the LISTEN. */
  direct: pg.PoolConfig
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

/** Drizzle runs only the store of Benchdog Authz, on the same pool as Kysely (plan D3). */
const grantsOn = (pool: pg.Pool) => pgAuthzStore(drizzle({ client: pool }))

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
  pool.on('error', error =>
    console.error(`kiln server: an idle connection failed: ${error.message}`),
  )
  return { env, db: databaseOn(pool), pool, direct }
})

/** The HTTP routes of this instance: GET /health, POST /session, the flags and Operate. */
export const startServer = once(async (source): Promise<Hono> => {
  const { env, db, pool } = await startDatabase(source)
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
    grants: grantsOn(pool),
    fetch: (input, init) => globalThis.fetch(input, init),
    tracker: await publishingTracker(env, db, pool),
    now: () => Date.now(),
    log: line => console.log(line),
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
    log: line => console.log(line),
  })

async function publishingTracker(
  env: ServerEnv,
  db: KilnDatabase,
  pool: pg.Pool,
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
    log: line => console.log(line),
    afterPass: webhooksOf(env, db),
    grants: grantsOn(pool),
  })
}

/** The Dovetail rooms of this instance, with the Postgres bus. */
export const startRooms = once(async (source): Promise<DovetailServer<KilnUser>> => {
  const { env, db, pool, direct } = await startDatabase(source)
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
    log: line => console.log(line),
    afterPass: webhooksOf(env, db),
    grants: grantsOn(pool),
  })
  return rooms.server
})
