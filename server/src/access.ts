// The access of the Kiln server (plan docs/plans/benchdog-iam.md, D3 and D4): who asks, and the
// checks of Benchdog Authz. Each guard of a route asks `need` for one permission of the policy
// (`policy.ts`). KILN_ROLES selects the one source of the roles (`org-roles.ts`): the teams of the
// GitHub org, or the grants of Benchdog behind the org. Only the Access pages write a
// grant (`access-store.ts`).
//
// - The principal of a request: the Kiln session or the host token (ADR 0015, `host-token.ts`) of
//   the bearer header, the session cookie of the dashboard (only on the routes that allow it), or
//   the service token (KILN_BENCHDOG_TOKEN).
// - When GitHub or the installation token fails, the lookup throws a `GitHubOrgError`, and each
//   guard answers 503: no access, and no role of before the error.
// - The service principal (`kiln:server`) gets its role from the token only. It has no grant, and
//   the server asks GitHub nothing for it.
import { createHash, timingSafeEqual } from 'node:crypto'
import {
  authorize,
  createAuthz,
  effectiveRoles,
  GitHubOrgError,
  memoryEngine,
  type Authz,
  type AuthzStore,
  type Grant,
  type Policy,
  type Principal,
} from '@benchdog-ts/authz'
import { principalOf as requestPrincipal } from '@benchdog-ts/hono/authz'
import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { parse } from 'hono/utils/cookie'
import type { KilnDatabase } from '@kiln/db'
import { isJwt, type HostIdentity } from './host-token.ts'
import type { GrantSource } from './org-roles.ts'
import {
  KILN_POLICY,
  Role,
  SERVICE_ID,
  servicePrincipal,
  userPrincipal,
  type Permission,
} from './policy.ts'
import { findSession, type KilnUser } from './sessions.ts'

/**
 * The cookie of a dashboard session (D5). The prefix `__Host-` needs `Secure`, `Path=/` and no
 * `Domain`, so a sibling host on `*.ember-workbench.dev` cannot set it. Only the Benchdog routes
 * read it: each Kiln route reads the bearer header only.
 */
export const SESSION_COOKIE = '__Host-kiln_benchdog'

const digest = (value: string) => createHash('sha256').update(value).digest()

/**
 * True when `given` equals `expected`. It compares the SHA-256 of each value with
 * `timingSafeEqual`, so the time does not tell the length or the first different byte.
 */
export function tokenMatches(given: string, expected: string): boolean {
  return timingSafeEqual(digest(given), digest(expected)) && expected !== ''
}

const bearerIn = (header: string | null | undefined) => /^Bearer (\S+)$/.exec(header ?? '')?.[1]
export const bearerOf = (request: Request) => bearerIn(request.headers.get('authorization'))

/**
 * The session of the cookie of the dashboard when the request signs in by it: it has the cookie
 * and no bearer token. Else null.
 */
export function cookieSession(request: Request): string | null {
  if (bearerOf(request)) return null
  return parse(request.headers.get('cookie') ?? '', SESSION_COOKIE)[SESSION_COOKIE] || null
}

/** The message of each refused write of a grant or a role: the org teams give the roles. */
export const accessInGitHub = (org: string): string =>
  `Access is managed in the GitHub org ${org}: add the person to a team`

/** The message of the 503 when GitHub does not give the roles. */
export const ROLES_UNAVAILABLE = 'GitHub did not give the roles, so the server refuses access'

/**
 * The store of the Access pages of the dashboard (`authzAdmin`). It reads the grants of a login
 * from the GitHub org, and lists none. Each write refuses with a 400: the teams of the org are
 * the one source of truth, so the dashboard is not a second source of access.
 */
export function githubManagedStore(grants: GrantSource, org: string): AuthzStore {
  const refuse = async (): Promise<never> => {
    throw new HTTPException(400, { message: accessInGitHub(org) })
  }
  return {
    grantsFor: async subject => (subject === SERVICE_ID ? [] : grants.grantsFor(subject)),
    grant: refuse,
    revoke: refuse,
    list: async () => [],
    roles: async () => ({}),
    putRole: refuse,
    deleteRole: refuse,
    auditLog: async () => [],
  }
}

/** How long a lookup tells that a login is an owner: the cache period of `githubOrgRoles`. */
const OWNER_MS = 5 * 60_000

export interface AccessOptions {
  db: KilnDatabase
  /** The grants of each login, from the teams of the GitHub org (`orgRoles`). */
  grants: GrantSource
  /** KILN_BENCHDOG_TOKEN. With no token, no request is the service. */
  serviceToken: string | undefined
  /** The check of a host token (ADR 0015). With none, the server accepts no host token. */
  host?: HostIdentity | null
  /** The policy with the roles of the other apps (`policyWith`). Default: the policy of Kiln. */
  policy?: Policy
  now: () => number
  /** Gets the error of a failed role lookup: the status and the rate limit, no token. */
  log: (line: string) => void
}

export interface Access {
  /** Benchdog Authz with the policy of Kiln, on the grants of the GitHub org. */
  authz: Authz
  /** The policy of `authz`. */
  policy: Policy
  /** The grants of each login, from the GitHub org. */
  grants: GrantSource
  /** The principal of a request, or null. Only `cookie: true` reads the session cookie. */
  principalOf(request: Request, options?: { cookie?: boolean }): Promise<Principal | null>
  /** The login of the session or the host token of an `Authorization` header, or null. */
  loginOf(header: string | undefined): Promise<string | null>
  /** The person of the host token of a request, or null. A session is not a host token. */
  hostUserOf(request: Request): Promise<KilnUser | null>
  /** True when the login has the role `owner`. Throws a `GitHubOrgError` when GitHub fails. */
  isOwner(login: string): Promise<boolean>
  /**
   * True when a lookup of the last 5 minutes in this process gave `owner`. The Benchdog group
   * `owners` is a sync predicate, so it reads this. A login with no lookup, an old lookup or a
   * failed lookup is not an owner.
   */
  knownOwner(login: string): boolean
}

export function createAccess(options: AccessOptions): Access {
  // The result of the last lookup of each login: whether it is an owner, and when.
  const owners = new Map<string, { owner: boolean; at: number }>()
  const grantsFor = async (subject: string): Promise<Grant[]> => {
    // The role of the service principal comes from the token, never from a grant.
    if (subject === SERVICE_ID) return []
    let grants: Grant[]
    try {
      grants = await options.grants.grantsFor(subject)
    } catch (error) {
      owners.delete(subject.toLowerCase())
      // A Drizzle error has the SQL and the login. The error of Postgres is its cause.
      const shown = error instanceof GitHubOrgError ? error : ((error as Error).cause ?? error)
      options.log(`roles: ${shown instanceof Error ? shown.message : 'the lookup failed'}`)
      throw error
    }
    owners.set(subject.toLowerCase(), {
      // With no tenant, and with the deny grants applied, as the policy does.
      owner: effectiveRoles({ id: subject }, [], grants, {}).includes(Role.Owner),
      at: options.now(),
    })
    return grants
  }
  const refuse = async (): Promise<never> => {
    throw new HTTPException(400, { message: 'The server writes no grant' })
  }
  const policy = options.policy ?? KILN_POLICY
  const authz = createAuthz({
    engine: memoryEngine(policy),
    grants: { grantsFor, grant: refuse, revoke: refuse, list: async () => [] },
  })

  /** An owner of a lookup of the last 5 minutes (the cache period of the roles). */
  const knownOwner = (login: string) => {
    const known = owners.get(login.toLowerCase())
    return known !== undefined && known.owner && options.now() - known.at < OWNER_MS
  }

  const hostUser = async (token: string | undefined) =>
    token && options.host && isJwt(token) ? options.host.userOf(token) : null

  const sessionUser = (token: string) => findSession(options.db, token, options.now())

  /** The person of a bearer token. A session has no dot, so it is never a JWT. */
  const userOf = (token: string) => (isJwt(token) ? hostUser(token) : sessionUser(token))

  async function principalOf(request: Request, { cookie = false } = {}) {
    const bearer = bearerOf(request)
    if (bearer && options.serviceToken && tokenMatches(bearer, options.serviceToken))
      return servicePrincipal()
    // A cookie has only a session: a host token comes in the bearer header.
    const session = cookie ? cookieSession(request) : null
    let user: KilnUser | null = null
    if (bearer) user = await userOf(bearer)
    else if (session) user = await sessionUser(session)
    return user ? userPrincipal(user.id) : null
  }

  return {
    authz,
    policy,
    grants: { grantsFor },
    principalOf,
    async loginOf(header) {
      const bearer = bearerIn(header)
      return bearer ? ((await userOf(bearer))?.id ?? null) : null
    },
    hostUserOf: request => hostUser(bearerOf(request)),
    isOwner: async login => (await grantsFor(login), knownOwner(login)),
    knownOwner,
  }
}

/** `need` with the access of the app, as the route files get it. */
export type Need = (
  c: Context,
  permission: Permission,
  denied: string,
  team?: string,
) => Promise<string>

/**
 * The guard of a route: the login of the principal when the policy allows `permission` (in the
 * tenant `team`), else a 401 with no principal, a 403 with `denied`, and a 503 when GitHub does
 * not give the roles. The `authz()` middleware
 * of `@benchdog-ts/hono/authz` reads the principal of the request first.
 */
export async function need(
  c: Context,
  access: Access,
  permission: Permission,
  denied: string,
  team?: string,
): Promise<string> {
  const dot = permission.lastIndexOf('.')
  const outcome = await authorize(access.authz, requestPrincipal(c), permission.slice(dot + 1), {
    kind: permission.slice(0, dot),
    ...(team === undefined ? {} : { tenant: team }),
    attributes: {},
  })
  // Authz denies with the reason ERROR when the lookup of the roles fails (fail closed). The
  // policy has no condition, so only the lookup of the roles gives this reason.
  if (outcome.status === 403 && outcome.decision.reason === 'ERROR')
    throw new HTTPException(503, { message: ROLES_UNAVAILABLE })
  if (outcome.status === 401) throw new HTTPException(401, { message: 'Sign in first' })
  if (outcome.status === 403) throw new HTTPException(403, { message: denied })
  return outcome.principal.id
}
