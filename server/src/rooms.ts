// The Dovetail rooms of the tracker: one room `team:<KEY>` for each team (Kiln Tracker PRD,
// "GET /dovetail/ws"). A session joins and writes a room only when its grants give its login a
// role of the team (D3: the grants are the one source of truth for the roles). The tracker
// (WI-12) checks each update, gives the keys and projects the documents.
import { createDovetailServer, type DovetailServer, type RoomAction } from '@dovetail-ts/server'
import {
  PostgresDocPersistence,
  PostgresNotificationStore,
  PostgresServerBus,
  type PgListener,
  type PgQueryable,
} from '@dovetail-ts/server/postgres'
import type { GrantStore } from '@benchdog-ts/authz'
import type { KilnDatabase } from '@kiln/db'
import { findAgent } from './agents.ts'
import { hasRole, rolesIn, TEAM_ROLES } from './policy.ts'
import { findSession, type KilnUser } from './sessions.ts'
import { teamOf, Tracker, type TrackerOptions } from './tracker.ts'

/** The `authenticate` and `authorize` hooks. Each room that is not a team room is refused. */
export function roomHooks(
  db: KilnDatabase,
  now: () => number,
  grants: Pick<GrantStore, 'grantsFor'>,
) {
  return {
    async authenticate(token: string | undefined): Promise<KilnUser | null> {
      if (!token) return null
      // An agent token joins the room of its team only, as its agent (FR-28).
      if (token.startsWith('a_')) {
        const agent = await findAgent(db, token)
        return agent ? { id: agent.agent, nodeId: '', agentTeam: agent.team } : null
      }
      return findSession(db, token, now())
    },
    async authorize(user: KilnUser | null, room: string, _action: RoomAction): Promise<boolean> {
      const team = teamOf(room)
      if (!user || team === null) return false
      if (user.agentTeam !== undefined) return user.agentTeam === team
      // A person joins only with an effective team role in the tenant: `team-admin`,
      // `team-member` or `team-guest`. An owner with no team role does not join. A revoked
      // grant, a deny grant and a row of `kiln_team_members` with no grant do not join.
      return hasRole(await rolesIn(grants, team, user.id), TEAM_ROLES)
    },
  }
}

export interface RoomsOptions {
  db: KilnDatabase
  /** The pool of the Dovetail stores and of the bus messages. */
  stores: PgQueryable
  /** The LISTEN of the bus, on a direct connection: Vercel runs more than one instance. */
  listener: PgListener
  now: () => number
  /** Gets the refused updates and the failed passes of the tracker, with no content. */
  log: (line: string) => void
  /** Runs after each pass of a team: the webhooks out (FR-29). */
  afterPass?: (team: string) => Promise<unknown>
  /** The grants of Benchdog Authz, for the role of a member. */
  grants: TrackerOptions['grants']
}

export interface Rooms {
  server: DovetailServer<KilnUser>
  tracker: Tracker
}

/** The Dovetail server of the rooms, with the stores and the bus on Postgres (ADR 0028). */
export async function createRooms(options: RoomsOptions): Promise<Rooms> {
  const bus = await PostgresServerBus.open({ db: options.stores, listener: options.listener })
  const tracker = new Tracker({
    db: options.db,
    docs: new PostgresDocPersistence(options.stores),
    bus,
    now: options.now,
    log: options.log,
    grants: options.grants,
    ...(options.afterPass ? { afterPass: options.afterPass } : {}),
  })
  const server = createDovetailServer<KilnUser>({
    ...roomHooks(options.db, options.now, options.grants),
    docs: tracker.docs,
    validateUpdate: tracker.validateUpdate,
    notifications: new PostgresNotificationStore(options.stores),
    bus,
    onError: error =>
      options.log(`rooms: ${error instanceof Error ? error.message : String(error)}`),
  })
  return { server, tracker }
}
