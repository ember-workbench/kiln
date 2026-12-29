// The Dovetail rooms of the tracker: one room `team:<KEY>` for each team (Kiln Tracker PRD,
// "GET /dovetail/ws"). A session joins and writes a room only when the source of
// KILN_ROLES (`org-roles.ts`) gives its login a role of the team. At each join,
// the server writes the room member row and the role of the team document from that role, so
// the app and `checkChange` read the role of now. The tracker (WI-12) checks each update,
// gives the keys and projects the documents.
import { createDovetailServer, type DovetailServer, type RoomAction } from '@dovetail-ts/server'
import {
  PostgresDocPersistence,
  PostgresNotificationStore,
  PostgresServerBus,
  type PgListener,
  type PgQueryable,
} from '@dovetail-ts/server/postgres'
import { GitHubOrgError } from '@benchdog-ts/authz'
import { TeamRole } from '@kiln/tracker-docs'
import type { KilnDatabase } from '@kiln/db'
import { findAgent } from './agents.ts'
import type { GrantSource } from './org-roles.ts'
import { hasRole, Role, rolesIn, TEAM_ROLES } from './policy.ts'
import { findSession, takeRoomToken, type KilnUser } from './sessions.ts'
import { teamOf, Tracker, type TrackerOptions } from './tracker.ts'

/**
 * The role of the team document for the effective roles of a person: `admin` for `team-admin`,
 * no role (a member) for `team-member` and `owner`, and `guest` for `team-guest` alone.
 */
export function docRoleOf(roles: readonly string[]): TeamRole | null {
  if (roles.includes(Role.TeamAdmin)) return TeamRole.Admin
  if (roles.includes(Role.TeamMember) || roles.includes(Role.Owner)) return null
  return TeamRole.Guest
}

/** What the server writes at the join of a person: the room member and the role of the document. */
export type Joined = (team: string, login: string, roles: readonly string[]) => Promise<void>

/** The `Joined` of the rooms: the row of `kiln_team_members`, then the role of the document. */
export function memberJoined(db: KilnDatabase, tracker: Pick<Tracker, 'setRole'>): Joined {
  return async (team, login, roles) => {
    await db
      .insertInto('kiln_team_members')
      .values({ team, login })
      .onConflict(conflict => conflict.columns(['team', 'login']).doNothing())
      .execute()
    await tracker.setRole(team, login, docRoleOf(roles))
  }
}

export interface RoomHookOptions {
  /** Runs at each join of a person. When it fails, the person does not join. */
  joined?: Joined
  log?: (line: string) => void
}

/** The `authenticate` and `authorize` hooks. Each room that is not a team room is refused. */
export function roomHooks(
  db: KilnDatabase,
  now: () => number,
  grants: GrantSource,
  options: RoomHookOptions = {},
) {
  const log = options.log ?? (() => {})
  // The roles that the last write of `joined` wrote, for each team and login of this process.
  // A write of the room writes the role again when the roles of GitHub changed since then, so a
  // connection that stays open does not keep an old role of the document (`checkChange` reads it).
  const written = new Map<string, string>()
  return {
    async authenticate(token: string | undefined): Promise<KilnUser | null> {
      if (!token) return null
      // An agent token joins the room of its team only, as its agent (FR-28).
      if (token.startsWith('a_')) {
        const agent = await findAgent(db, token)
        return agent ? { id: agent.agent, nodeId: '', agentTeam: agent.team } : null
      }
      // A room token of a host app (ADR 0015): it works one time. `authorize` checks the role as
      // for a session.
      if (token.startsWith('r_')) return takeRoomToken(db, token, now())
      return findSession(db, token, now())
    },
    async authorize(user: KilnUser | null, room: string, action: RoomAction): Promise<boolean> {
      const team = teamOf(room)
      if (!user || team === null) return false
      if (user.agentTeam !== undefined) return user.agentTeam === team
      // A person joins only with an effective team role in the tenant: `team-admin`,
      // `team-member` or `team-guest`. An owner with no team role does not join. A login that
      // the org gives no role and a row of `kiln_team_members` with no role do not join. When
      // GitHub fails, nobody joins (fail closed).
      let roles: string[]
      try {
        roles = await rolesIn(grants, team, user.id)
      } catch (error) {
        if (!(error instanceof GitHubOrgError)) throw error
        log(`roles: ${error.message}`)
        return false
      }
      if (!hasRole(roles, TEAM_ROLES)) return false
      const key = `${team}/${user.id.toLowerCase()}`
      const now = [...roles].sort().join(',')
      if (options.joined && (action === 'join' || written.get(key) !== now))
        try {
          written.delete(key)
          await options.joined(team, user.id, roles)
          written.set(key, now)
        } catch (error) {
          log(
            `rooms: the join of ${team} failed: ${error instanceof Error ? error.message : 'error'}`,
          )
          return false
        }
      return true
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
  /** The grants of each login, from the teams of the GitHub org: the role of a member. */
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
    ...roomHooks(options.db, options.now, options.grants, {
      joined: memberJoined(options.db, tracker),
      log: options.log,
    }),
    docs: tracker.docs,
    validateUpdate: tracker.validateUpdate,
    notifications: new PostgresNotificationStore(options.stores),
    bus,
    onError: error =>
      options.log(`rooms: ${error instanceof Error ? error.message : String(error)}`),
  })
  return { server, tracker }
}
