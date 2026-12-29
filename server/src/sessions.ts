// The sessions of the Kiln server (FR-1). The token of a session is random, and the database
// keeps only its SHA-256. The server never keeps the GitHub token.
import { createHash, randomBytes } from 'node:crypto'
import type { KilnDatabase } from '@kiln/db'

/** The life of a session: one day. The app asks for a new one with its GitHub token. */
export const SESSION_SECONDS = 86_400

/**
 * The life of a room token (ADR 0015): the time to open one connection. A token works one time, so
 * the client asks for a new one at each connection.
 */
export const ROOM_TOKEN_SECONDS = 60

/** The user of a session, for the hooks of Dovetail. `id` is the GitHub login. */
export interface KilnUser {
  id: string
  nodeId: string
  /** The team of an agent token (FR-28). A person has none. */
  agentTeam?: string
}

const digestOf = (session: string) => createHash('sha256').update(session).digest('hex')

/** A new session for a GitHub user. It also deletes the sessions that ended. */
export async function createSession(
  db: KilnDatabase,
  user: { login: string; node_id: string },
  nowMs: number,
): Promise<{ session: string; login: string; expires: number }> {
  const session = `s_${randomBytes(24).toString('base64url')}`
  await db.deleteFrom('kiln_sessions').where('expires_at', '<=', new Date(nowMs)).execute()
  await db
    .insertInto('kiln_sessions')
    .values({
      digest: digestOf(session),
      login: user.login,
      node_id: user.node_id,
      expires_at: new Date(nowMs + SESSION_SECONDS * 1000),
    })
    .execute()
  return { session, login: user.login, expires: SESSION_SECONDS }
}

/** The user of a session that has not ended, or null. */
export async function findSession(
  db: KilnDatabase,
  session: string,
  nowMs: number,
): Promise<KilnUser | null> {
  const row = await db
    .selectFrom('kiln_sessions')
    .select(['login', 'node_id'])
    .where('digest', '=', digestOf(session))
    .where('expires_at', '>', new Date(nowMs))
    .executeTakeFirst()
  return row ? { id: row.login, nodeId: row.node_id } : null
}

/** Ends a session: the dashboard sign-out (D5). */
export async function endSession(db: KilnDatabase, session: string): Promise<void> {
  await db.deleteFrom('kiln_sessions').where('digest', '=', digestOf(session)).execute()
}

/**
 * A token of a short life for the rooms (ADR 0015). It has its own table, so no route that reads a
 * session accepts it. The table keeps only its SHA-256. It also deletes the tokens that ended.
 */
export async function createRoomToken(
  db: KilnDatabase,
  user: KilnUser,
  nowMs: number,
): Promise<{ token: string; login: string; expires: number }> {
  const token = `r_${randomBytes(24).toString('base64url')}`
  await db.deleteFrom('kiln_room_tokens').where('expires_at', '<=', new Date(nowMs)).execute()
  await db
    .insertInto('kiln_room_tokens')
    .values({
      digest: digestOf(token),
      login: user.id,
      node_id: user.nodeId,
      expires_at: new Date(nowMs + ROOM_TOKEN_SECONDS * 1000),
    })
    .execute()
  return { token, login: user.id, expires: ROOM_TOKEN_SECONDS }
}

/**
 * The user of a room token that has not ended, or null. It deletes the token, so a copy opens no
 * second connection. Only the rooms call it.
 */
export async function takeRoomToken(
  db: KilnDatabase,
  token: string,
  nowMs: number,
): Promise<KilnUser | null> {
  const row = await db
    .deleteFrom('kiln_room_tokens')
    .where('digest', '=', digestOf(token))
    .where('expires_at', '>', new Date(nowMs))
    .returning(['login', 'node_id'])
    .executeTakeFirst()
  return row ? { id: row.login, nodeId: row.node_id } : null
}
