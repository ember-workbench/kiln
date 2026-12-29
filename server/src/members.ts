// The members of a team and their roles (Kiln Tracker FR-29, WI-26). KILN_ROLES selects the source
// of the roles (`org-roles.ts`). By default, the teams of the GitHub org
// give the roles (ADR "Kiln takes roles from GitHub org teams"): `kiln-admins` is an admin of
// each team, and `kiln-members` is a member of each team. To give access, add the person to a
// team of the org. To remove it, remove the person from the team: the role ends within 5 minutes.
//
// The table `kiln_team_members` lists the room members: the rooms add a row at each join. No
// code reads it for access. The routes that wrote a role refuse each write with a 410, so they
// are not a second source of access. They keep their path and their guard (401 and 403).
//
// Each team is private: only a person with a role of the team joins its room, reads it in
// GET /teams, GET /cycles and the search.
import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { PREFIX } from '@kiln/tracker'
import type { ServerDeps } from './app.ts'
import { ACCESS_IN_BENCHDOG } from './access-store.ts'
import { accessInGitHub, type Need } from './access.ts'
import { Permission, Role, rolesIn } from './policy.ts'

export interface Guards {
  loginOf: (header: string | undefined) => Promise<string | null>
  need: Need
}

export const ADMINS_ONLY = 'Owners and admins of the team only'

export const teamParam = (team: string): string => {
  if (!PREFIX.test(team)) throw new HTTPException(404, { message: 'No such team' })
  return team
}

/** The role name of the answer for the effective roles of a login in a team, or null. */
const roleName = (roles: readonly string[]): string | null =>
  roles.includes(Role.TeamAdmin)
    ? 'admin'
    : roles.includes(Role.TeamMember)
      ? 'member'
      : roles.includes(Role.TeamGuest)
        ? 'guest'
        : null

export function memberRoutes(app: Hono, deps: ServerDeps, guards: Guards): void {
  const refused = () =>
    new HTTPException(410, {
      message: deps.accessStore ? ACCESS_IN_BENCHDOG : accessInGitHub(deps.env.KILN_GITHUB_ORG),
    })

  // The room members of the team with their role now, for each member of the team and the
  // owners. A room member that the org gives no role of the team is not in the list.
  app.get('/teams/:team/members', async c => {
    const team = teamParam(c.req.param('team'))
    await guards.need(c, Permission.MemberRead, 'Members of the team only', team)
    const rows = await deps.db
      .selectFrom('kiln_team_members')
      .select('login')
      .where('team', '=', team)
      .orderBy('login')
      .execute()
    const members: { login: string; role: string }[] = []
    for (const { login } of rows) {
      const role = roleName(await rolesIn(deps.grants, team, login))
      if (role) members.push({ login, role })
    }
    return c.json({ members })
  })

  // The GitHub org or Benchdog gives the roles: a write of a role refuses (owners and admins see the 410).
  app.post('/teams/:team/members', async c => {
    const team = teamParam(c.req.param('team'))
    await guards.need(c, Permission.MemberWrite, ADMINS_ONLY, team)
    throw refused()
  })

  app.post('/teams/:team/members/:login/remove', async c => {
    const team = teamParam(c.req.param('team'))
    await guards.need(c, Permission.MemberWrite, ADMINS_ONLY, team)
    throw refused()
  })
}
