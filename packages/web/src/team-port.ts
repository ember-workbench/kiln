// The tracker port of a host in a browser (Kiln Tracker WI-13): GET /teams, then the room of the
// first team with Dovetail.
import { defineValue, list, readValue, text } from '@kiln/github'
import type { KilnServerPort, TeamSource, TrackerPort } from '@kiln/host'

/** The answer of GET /teams of the Kiln server (Tracker WI-13). */
const TeamsValue = defineValue<{ teams: readonly string[] }>('kiln-teams', { teams: list(text()) })

/** What the opener of a team room gets (Tracker WI-13). */
export interface TeamRoomOptions {
  /** The Dovetail endpoint of the Kiln server: `wss://<server>/dovetail/ws`. */
  url: string
  /** The key of the team: the room is `team:<KEY>`. */
  team: string
  login: string
  /** The token for the auth of the Dovetail connection. Each connection asks for it. */
  token: () => Promise<string | null>
  /** Keeps each change on the device until the server has it (NFR-4), for the next start of Kiln. */
  keepUnsent: boolean
}

export type OpenRoom = (options: TeamRoomOptions) => Promise<TeamSource>

/** Opens the room with Dovetail. It loads with the first open, so the start of Kiln does not. */
const openDovetailRoom: OpenRoom = async options =>
  (await import('./team-room.ts')).openTeamRoom(options)

/**
 * GET /teams, then the room of the first team of the user, once. A failed open is not kept,
 * so the next visit tries again.
 */
export function teamPort(
  server: KilnServerPort,
  room: () => Omit<TeamRoomOptions, 'team'>,
  openRoom: OpenRoom = openDovetailRoom,
): TrackerPort {
  let opened: Promise<TeamSource | null> | null = null
  const open = async (): Promise<TeamSource | null> => {
    const answer = await server.request('GET', '/teams')
    // A failure throws, so `opened` is not kept and the next visit asks again.
    if (answer.status !== 200) throw new Error(`GET /teams answered ${answer.status}`)
    const [team] = readValue(TeamsValue, answer.body).value.teams
    return team ? openRoom({ ...room(), team }) : null
  }
  return {
    openTeam: () =>
      (opened ??= open().catch(error => {
        opened = null
        throw error
      })),
  }
}
