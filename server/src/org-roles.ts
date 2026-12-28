// The source of the roles of Kiln and of the Benchdog dashboard. KILN_ROLES selects one
// (`rolesSource`), and each guard, room and tracker check reads its roles from it:
//
// - `github` (`orgRoles`): the teams of the GitHub org (ADR "Kiln takes roles from GitHub org
//   teams"). The server writes no grant.
// - `benchdog` (`benchdogRoles`): the grants of Benchdog, only for an active member of the org.
//
// `githubOrgRoles` of @benchdog-ts/authz does the GitHub calls of the teams and their cache (5
// minutes at most). This file maps its roles to the grants of the Kiln policy (`policy.ts`):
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
import {
  effectiveRoles,
  githubOrgRoles,
  GitHubOrgError,
  type Grant,
  type GrantStore,
} from '@benchdog-ts/authz'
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
  /**
   * The role in the org of an active member: `admin` for an org owner. Null for another login.
   * It keeps an answer for 4 minutes. Throws a `GitHubOrgError` when GitHub or the token fails.
   */
  membership(login: string): Promise<Membership>
  /** The active members of the org, with no cache. Throws a `GitHubOrgError` when GitHub fails. */
  members(): Promise<{ login: string; role: 'admin' | 'member' }[]>
  /** Removes one login, or each login, from the cache. */
  invalidate(login?: string): void
}

export type Membership = 'admin' | 'member' | null

/** With the 1 minute that Lumberyard keeps a role, a person who leaves has no role in 5 minutes. */
const MEMBERSHIP_MS = 4 * 60_000
/** Any GitHub login can have a session, so the cache has a limit. */
const MEMBERSHIPS_MAX = 1000

/** The grants of an org owner, from each source: a wrong grant cannot lock an owner out. */
const OWNER_ROLES = [Role.Owner, Role.TeamAdmin, Role.Admin] as const

const grantsOf = (login: string, roles: readonly Role[]) =>
  roles.map((role): Grant => ({ subject: login, role }))

/** GET /orgs/{org}<path> with the installation token. Throws a `GitHubOrgError` with no answer. */
async function orgGet(options: OrgRolesOptions, path: string, missing?: 404): Promise<unknown> {
  const url = `/orgs/${encodeURIComponent(options.org)}${path}`
  const failed = (reason: unknown, status?: number) =>
    new GitHubOrgError(`GitHub GET ${url} failed: ${String(reason)}`, status ? { status } : {})
  let res: Response
  try {
    const token = await options.token()
    const api = (options.apiUrl ?? 'https://api.github.com').replace(/\/+$/, '')
    res = await (options.fetch ?? globalThis.fetch)(`${api}${url}`, {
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
  if (res.status === missing) return null
  if (!res.ok) throw failed(res.status, res.status)
  return res.json().catch(() => null)
}

/** https://docs.github.com/rest/orgs/members#list-organization-members, each page. */
async function readMembers(options: OrgRolesOptions, role: 'admin' | 'member') {
  const members: { login: string; role: 'admin' | 'member' }[] = []
  for (let page = 1; ; page++) {
    const found = await orgGet(options, `/members?role=${role}&per_page=100&page=${page}`)
    if (!Array.isArray(found)) throw new GitHubOrgError('GitHub gave no list of the members')
    for (const { login } of found as { login: string }[]) members.push({ login, role })
    if (found.length < 100) return members
  }
}

/**
 * GET /orgs/{org}/memberships/{username}, the first call of `githubOrgRoles`. That one gives no
 * role to a member with no team, so it cannot tell the member from another login.
 * https://docs.github.com/rest/orgs/members#get-organization-membership-for-a-user
 */
async function readMembership(options: OrgRolesOptions, login: string): Promise<Membership> {
  const path = `/memberships/${encodeURIComponent(login)}`
  const body = (await orgGet(options, path, 404)) as { state?: unknown; role?: unknown } | null
  if (body?.state !== 'active') return null
  return body.role === 'admin' ? 'admin' : 'member'
}

/** `readMembership` with a cache. Two calls at the same time make one GitHub call. */
function cachedMembership(options: OrgRolesOptions) {
  const now = options.now ?? Date.now
  const cache = new Map<string, { answer: Promise<Membership>; at: number }>()
  return {
    membership(login: string): Promise<Membership> {
      const key = login.toLowerCase()
      const hit = cache.get(key)
      if (hit && now() - hit.at < MEMBERSHIP_MS) return hit.answer
      cache.delete(key)
      if (cache.size >= MEMBERSHIPS_MAX) cache.delete(cache.keys().next().value!)
      const entry = { answer: readMembership(options, login), at: now() }
      cache.set(key, entry)
      entry.answer.catch(() => {
        if (cache.get(key) === entry) cache.delete(key)
      })
      return entry.answer
    },
    forget: (login?: string) =>
      login === undefined ? cache.clear() : void cache.delete(login.toLowerCase()),
  }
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
  const { membership, forget } = cachedMembership(options)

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
      return grantsOf(login, roles)
    },
    membership,
    members: async () =>
      (await Promise.all([readMembers(options, 'admin'), readMembers(options, 'member')])).flat(),
    // No cache: the hook asks one time for a pull request, so a new member must count at once.
    isMember: async login => (await readMembership(options, login)) !== null,
    invalidate(login) {
      kiln.invalidate(login)
      dashboard.invalidate(login)
      forget(login)
    },
  }
}

/**
 * The grants of Benchdog, behind the GitHub org. A login that is not an active member has no
 * grant, also when the store has one. An org owner has each role, and the store is not read. The
 * store has each login in lower case, and the grants go to the login as asked: Authz compares
 * the subject exactly. When GitHub or the store fails, it throws, so each caller refuses access.
 */
export function benchdogRoles(org: Pick<OrgRoles, 'membership'>, store: GrantSource): GrantSource {
  return {
    async grantsFor(login) {
      // The role of the service token comes from the token only (D4).
      if (login === SERVICE_ID) return []
      const membership = await org.membership(login)
      if (membership === null) return []
      if (membership === 'admin') return grantsOf(login, OWNER_ROLES)
      const grants = await store.grantsFor(login.toLowerCase())
      const held = grants.map((grant): Grant => ({ ...grant, subject: login }))
      // An owner is an admin of each team, as the team `kiln-admins` of the org gives it: a room
      // needs a team role.
      return effectiveRoles({ id: login }, [], held, {}).includes(Role.Owner)
        ? [...held, { subject: login, role: Role.TeamAdmin }]
        : held
    },
  }
}

/** The values of KILN_ROLES. */
export const ROLES_FROM = ['github', 'benchdog'] as const
export type RolesFrom = (typeof ROLES_FROM)[number]

/** The one source of the roles of this server (KILN_ROLES). */
export const rolesSource = (from: RolesFrom, org: OrgRoles, store: GrantSource): GrantSource =>
  from === 'benchdog' ? benchdogRoles(org, store) : org
