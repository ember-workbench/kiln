// The roles of Kiln and of the Benchdog dashboard come from the teams of the GitHub org (ADR
// "Kiln takes roles from GitHub org teams", which replaces the role source of ADR 0009). The org
// teams are the one source of truth: the server writes no grant. `githubOrgRoles` of
// @benchdog-ts/authz does each GitHub call and the cache (5 minutes at most). This file only
// maps its roles to the grants of the Kiln policy (`policy.ts`).
//
// - An org owner: `owner` and `team-admin` in each team, and the dashboard role `admin`.
// - `<KILN_TEAM_PREFIX>admins`: `owner` and `team-admin` in each team.
// - `<KILN_TEAM_PREFIX>members`: `team-member` in each team.
// - `<KILN_BENCHDOG_TEAM_PREFIX>admins|approvers|editors|viewers`: the dashboard role
//   `admin|approver|editor|viewer`. Two teams give the higher role.
// - Another login: no grant. Each Kiln route then answers as for a user with no grant.
//
// The grants have no tenant, so a role applies in each team and in each environment. When GitHub
// or the token fails, `grantsFor` throws a `GitHubOrgError`: each caller refuses access.
import { githubOrgRoles, GitHubOrgError, type Grant, type GrantStore } from '@benchdog-ts/authz'
import { Role, SERVICE_ID } from './policy.ts'

/** The roles of the Kiln teams, from the lowest to the highest. */
const KILN_ROLES = ['member', 'admin'] as const
/** The roles of the Benchdog teams, from the lowest to the highest (the dashboard roles). */
const DASHBOARD_ROLES = [Role.Viewer, Role.Editor, Role.Approver, Role.Admin] as const

export interface OrgRolesOptions {
  /** KILN_GITHUB_ORG, such as `Ember-Workbench`. */
  org: string
  /** KILN_TEAM_PREFIX, such as `kiln-`. */
  kilnPrefix: string
  /** KILN_BENCHDOG_TEAM_PREFIX, such as `benchdog-`. */
  benchdogPrefix: string
  /** An installation token of the Kiln GitHub App with Members: read (`github-app.ts`). */
  token: () => Promise<string>
  fetch?: typeof globalThis.fetch
  /** KILN_GITHUB_API_URL. */
  apiUrl?: string
  /** The cache period. Default and maximum: 5 minutes. */
  cacheMs?: number
  now?: () => number
}

/** The source of the grants of Benchdog Authz: the grants of one login. */
export type GrantSource = Pick<GrantStore, 'grantsFor'>

export interface OrgRoles extends GrantSource {
  /**
   * True when the login is an active member of the org, also when the membership is private and
   * when the login is in no team. Throws a `GitHubOrgError` when GitHub or the token fails.
   */
  isMember(login: string): Promise<boolean>
  /** Removes one login, or each login, from the cache. */
  invalidate(login?: string): void
}

/**
 * GET /orgs/{org}/memberships/{username}, the first call of `githubOrgRoles`. That one gives no
 * role to a member with no team, so it cannot tell the member from another login.
 * https://docs.github.com/rest/orgs/members#get-organization-membership-for-a-user
 */
async function isMember(options: OrgRolesOptions, login: string): Promise<boolean> {
  const path = `/orgs/${encodeURIComponent(options.org)}/memberships/${encodeURIComponent(login)}`
  const failed = (reason: unknown, status?: number) =>
    new GitHubOrgError(`GitHub GET ${path} failed: ${String(reason)}`, status ? { status } : {})
  let res: Response
  try {
    const token = await options.token()
    const api = (options.apiUrl ?? 'https://api.github.com').replace(/\/+$/, '')
    res = await (options.fetch ?? globalThis.fetch)(`${api}${path}`, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
        'user-agent': 'kiln-server',
      },
    })
  } catch (error) {
    throw failed(error)
  }
  if (res.status === 404) return false
  if (!res.ok) throw failed(res.status, res.status)
  const membership = (await res.json().catch(() => null)) as { state?: unknown } | null
  return membership?.state === 'active'
}

export function orgRoles(options: OrgRolesOptions): OrgRoles {
  const shared = {
    org: options.org,
    token: options.token,
    ...(options.fetch ? { fetch: options.fetch } : {}),
    ...(options.apiUrl ? { apiUrl: options.apiUrl } : {}),
    ...(options.cacheMs === undefined ? {} : { cacheMs: options.cacheMs }),
    ...(options.now ? { now: options.now } : {}),
  }
  // The default team map is the plural of each role: `kiln-admins`, `kiln-members`.
  const kiln = githubOrgRoles({
    ...shared,
    teamPrefix: options.kilnPrefix,
    roles: KILN_ROLES,
    ownerRole: 'admin',
  })
  const dashboard = githubOrgRoles({
    ...shared,
    teamPrefix: options.benchdogPrefix,
    roles: DASHBOARD_ROLES,
    ownerRole: Role.Admin,
  })

  return {
    async grantsFor(login) {
      // The role of the service token comes from the token only (D4).
      if (login === SERVICE_ID) return []
      const [kilnRole, dashboardRole] = await Promise.all([
        kiln.roleFor(login),
        dashboard.roleFor(login),
      ])
      const roles: Role[] = []
      if (kilnRole === 'admin') roles.push(Role.Owner, Role.TeamAdmin)
      if (kilnRole === 'member') roles.push(Role.TeamMember)
      if (dashboardRole) roles.push(dashboardRole)
      return roles.map((role): Grant => ({ subject: login, role }))
    },
    isMember: login => isMember(options, login),
    invalidate(login) {
      kiln.invalidate(login)
      dashboard.invalidate(login)
    },
  }
}
