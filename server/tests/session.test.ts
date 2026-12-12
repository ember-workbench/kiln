// FR-1 of the Kiln Tracker PRD: POST /session checks the token of the app with GET /user of
// GitHub, gives a session, and does not keep the GitHub token. Also GET /health and CORS.
import { sql } from 'kysely'
import { beforeEach, describe, expect, it } from 'vitest'
import { MIGRATIONS, type KilnDatabase } from '@kiln/db'
import { createApp } from '../src/app.ts'
import { findSession, SESSION_SECONDS } from '../src/sessions.ts'
import { json, migratedDatabase, ORIGIN, postSession, serverDeps, TOKEN, USER } from './support.ts'

/** Each text value of each row of each table, as one string. */
async function everyValue(db: KilnDatabase): Promise<string> {
  const { rows } = await sql<{ name: string }>`
    select table_name as name from information_schema.tables
    where table_schema = 'public'`.execute(db)
  const values: unknown[] = []
  for (const { name } of rows) {
    const table = await sql<Record<string, unknown>>`select * from ${sql.table(name)}`.execute(db)
    for (const row of table.rows) values.push(...Object.values(row))
  }
  return JSON.stringify(values)
}

const sessionCount = async (db: KilnDatabase) =>
  Number(
    (
      await db
        .selectFrom('kiln_sessions')
        .select(eb => eb.fn.countAll().as('count'))
        .executeTakeFirstOrThrow()
    ).count,
  )

describe('POST /session', () => {
  let db: KilnDatabase
  beforeEach(async () => {
    db = (await migratedDatabase()).db
  }, 30_000)

  it('gives a session for the GitHub login, and the database has no GitHub token', async () => {
    const { deps, sent } = serverDeps(db, [json(USER)])
    const res = await createApp(deps).fetch(postSession({ token: TOKEN }))
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN)
    const body = (await res.json()) as { session: string; login: string; expires: number }
    expect(body).toEqual({
      session: expect.stringMatching(/^s_[\w-]{32}$/),
      login: 'octocat',
      expires: 86400,
    })
    expect(sent).toEqual([
      {
        url: 'https://api.github.com/user',
        headers: expect.objectContaining({
          authorization: `Bearer ${TOKEN}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
        }),
      },
    ])
    const stored = await everyValue(db)
    expect(stored).not.toContain(TOKEN)
    expect(stored).not.toContain(body.session)
    expect(await sessionCount(db)).toBe(1)
    expect(await findSession(db, body.session, deps.now())).toEqual({
      id: 'octocat',
      nodeId: USER.node_id,
    })
  })

  it('answers 401 and makes no session when GitHub refuses the token', async () => {
    const { deps } = serverDeps(db, [json({ message: 'Bad credentials' }, 401)])
    const res = await createApp(deps).fetch(postSession({ token: 'ghu_revoked' }))
    expect(res.status).toBe(401)
    expect(await sessionCount(db)).toBe(0)
  })

  it('answers 502 and makes no session when GitHub fails', async () => {
    for (const answer of [json({}, 503), new TypeError('fetch failed'), json({ login: 7 })]) {
      const { deps } = serverDeps(db, [answer])
      const res = await createApp(deps).fetch(postSession({ token: TOKEN }))
      expect(res.status).toBe(502)
    }
    expect(await sessionCount(db)).toBe(0)
  })

  it('answers 400 to a body with no token, and does not call GitHub', async () => {
    for (const body of ['not json', {}, { token: '' }, { token: 7 }]) {
      const { deps, sent } = serverDeps(db, [])
      const res = await createApp(deps).fetch(postSession(body))
      expect(res.status).toBe(400)
      expect(sent).toEqual([])
    }
  })

  it('answers 403 to an origin that is not in KILN_ALLOWED_ORIGINS', async () => {
    const { deps, sent } = serverDeps(db, [])
    const res = await createApp(deps).fetch(postSession({ token: TOKEN }, 'https://evil.example'))
    expect(res.status).toBe(403)
    expect(sent).toEqual([])
  })

  it('accepts a call with no origin: the desktop main process', async () => {
    const { deps } = serverDeps(db, [json(USER)])
    const res = await createApp(deps).fetch(postSession({ token: TOKEN }, null))
    expect(res.status).toBe(200)
  })

  it('answers the preflight of an allowed origin', async () => {
    const { deps } = serverDeps(db, [])
    const res = await createApp(deps).fetch(
      new Request('https://kiln-server.vercel.app/session', {
        method: 'OPTIONS',
        headers: { origin: 'kiln://app', 'access-control-request-method': 'POST' },
      }),
    )
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe('kiln://app')
  })
})

describe('a session', () => {
  let db: KilnDatabase
  beforeEach(async () => {
    db = (await migratedDatabase()).db
  }, 30_000)

  it('ends after one day', async () => {
    const { deps, later } = serverDeps(db, [json(USER)])
    const { session } = (await (
      await createApp(deps).fetch(postSession({ token: TOKEN }))
    ).json()) as {
      session: string
    }
    later(SESSION_SECONDS * 1000 - 1)
    expect(await findSession(db, session, deps.now())).not.toBeNull()
    later(1)
    expect(await findSession(db, session, deps.now())).toBeNull()
    expect(await findSession(db, 's_unknown', deps.now())).toBeNull()
  })
})

describe('GET /health', () => {
  it('gives the last migration of the database', async () => {
    const { db } = await migratedDatabase()
    const { deps, logs } = serverDeps(db, [])
    const res = await createApp(deps).fetch(new Request('https://kiln-server.vercel.app/health'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok', migration: Object.keys(MIGRATIONS).at(-1) })
    expect(logs).toEqual([expect.stringMatching(/^GET \/health 200 \d+ms$/)])
  })
})
