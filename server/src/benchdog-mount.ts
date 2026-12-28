// The Benchdog admin API and the dashboard in the Kiln server (plan docs/plans/benchdog-iam.md,
// D1 to D3 and work item 2): `@benchdog-ts/hono` at /benchdog/api/*, and the files of
// `@benchdog-ts/dashboard` at /benchdog/*. The stores are `KyselyStore` and
// `KyselyMetricStore` on the Postgres of Kiln, and the ClickHouse of Benchdog Observe when
// KILN_OBSERVE_CLICKHOUSE_URL is set. Benchdog Authz with the policy of Kiln decides each
// dashboard permission (ADR 0105 of Benchdog), and `authzAdmin()` serves the Access pages. The
// roles come from the source of KILN_ROLES (`org-roles.ts`). With `github`, the Access pages refuse
// each write. With `benchdog`, an owner gives and removes the roles there (`access-store.ts`).
//
// The CSRF rule: on /benchdog/api/* (and the sign-out), a request that signs in by the session cookie with an
// unsafe method must have `Origin` equal to the origin of KILN_PUBLIC_URL. The hosts of
// `*.ember-workbench.dev` are the same site, so SameSite=Lax alone does not stop them.
import { readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { AuthzAdminHandler, User } from '@benchdog-ts/admin-api'
import { authzAdmin, type AuthzAdminOptions } from '@benchdog-ts/admin-api/authz'
import {
  withAuditSinks,
  type AuditSink,
  type FlagStore,
  type ObserveStore,
  type PrivacyStore,
  type SourceMapStore,
} from '@benchdog-ts/core'
import { dashboardDir } from '@benchdog-ts/dashboard'
import { benchdog } from '@benchdog-ts/hono'
import {
  KyselyMetricStore,
  KyselyStore,
  type BenchdogTables,
  type MetricTables,
} from '@benchdog-ts/kysely'
import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { Kysely } from 'kysely'
import { cookieSession, githubManagedStore, ROLES_UNAVAILABLE, type Access } from './access.ts'
import { accessUsers, managedStore } from './access-store.ts'
import type { ServerDeps } from './app.ts'
import { benchdogHook } from './benchdog-hook.ts'
import { signInRoutes } from './benchdog-sign-in.ts'
import { publicOrigin } from './config.ts'
import { KILN_POLICY, Role, SERVICE_ID, servicePrincipal, userPrincipal } from './policy.ts'

/** The base path of the admin API. */
export const API_PATH = '/benchdog/api'

/** True for the paths of Benchdog: /benchdog and each path under it. */
export const isBenchdogPath = (path: string) =>
  path === '/benchdog' || path.startsWith('/benchdog/')

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * The flag store of Benchdog on the Kiln database. Each new audit entry goes to `benchdogHook`
 * in the process (D6): no webhook secret and no HTTP call. A hook that fails does not fail the
 * write: the log gets the seq of the entry, and no content.
 */
export function benchdogStore(deps: ServerDeps): FlagStore {
  const hook: AuditSink = {
    async send(entry) {
      await benchdogHook(JSON.stringify(entry), deps)
    },
  }
  return withAuditSinks(new KyselyStore(deps.db as unknown as Kysely<BenchdogTables>), [hook], {
    onError: (_error, entry) => deps.log(`benchdog sink: entry ${entry.seq} failed`),
  })
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.map': 'application/json',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
}

/**
 * The files of the dashboard, by their path under /benchdog/. The server serves only these
 * paths, so no path can read a file outside the folder.
 */
function dashboardFiles(dir: string): Map<string, string> {
  const files = new Map<string, string>()
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true }))
    if (entry.isFile()) {
      const full = join(entry.parentPath, entry.name)
      files.set(
        full
          .slice(dir.length)
          .replace(/^[/\\]+/, '')
          .split('\\')
          .join('/'),
        full,
      )
    }
  return files
}

/** The files of the dashboard in the folder `dir`. The first request reads the folder. */
function dashboardRoutes(app: Hono, dir: string): void {
  let files: Map<string, string> | undefined
  const bytes = new Map<string, Uint8Array>()
  app.get('/benchdog', c => c.redirect('/benchdog/', 308))
  app.get('/benchdog/*', c => {
    files ??= dashboardFiles(dir)
    const path = c.req.path.slice('/benchdog/'.length) || 'index.html'
    const file = files.get(path)
    if (!file) return c.json({ error: 'No such route' }, 404)
    let body = bytes.get(path)
    if (!body) bytes.set(path, (body = readFileSync(file)))
    return c.body(body as Uint8Array<ArrayBuffer>, 200, {
      'content-type': CONTENT_TYPES[extname(path)] ?? 'application/octet-stream',
      'cache-control': path === 'index.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
      'x-frame-options': 'DENY',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    })
  })
}

export interface BenchdogMountOptions {
  access: Access
  /** The flag store that each writer uses: the admin API, and Kiln through the in-process client. */
  store: FlagStore
  /**
   * The Observe data (KILN_OBSERVE_CLICKHOUSE_URL): the traces, the logs, the issues, the RUM and
   * the events of the Observe pages, the consent log, and the source maps. With none, the Observe
   * pages answer 404. The admin API checks `observe.read` and the other Observe permissions of
   * each user with the roles of Kiln.
   */
  observe?: (ObserveStore & PrivacyStore & SourceMapStore) | undefined
}

export function benchdogRoutes(app: Hono, deps: ServerDeps, options: BenchdogMountOptions): void {
  const { access } = options
  const own = publicOrigin(deps.env)
  const environment = deps.flagEnv.KILN_FLAGS_ENVIRONMENT

  const principalFor = (user: User) =>
    user.id === SERVICE_ID ? servicePrincipal() : userPrincipal(user.id)
  const allowed = async (user: User, permission: string, tenant?: string) => {
    const dot = permission.lastIndexOf('.')
    const decision = await access.authz.can(principalFor(user), permission.slice(dot + 1), {
      kind: permission.slice(0, dot),
      ...(tenant === undefined ? {} : { tenant }),
      attributes: {},
    })
    // The lookup of the roles failed: no access, and a 503 in place of a wrong 403.
    if (decision.reason === 'ERROR') throw new HTTPException(503, { message: ROLES_UNAVAILABLE })
    return decision.allow
  }

  // The access that applies now, from the source of KILN_ROLES, and no write.
  const store = githubManagedStore(access.grants, deps.env.KILN_GITHUB_ORG)
  // The grants of the dashboard: the GitHub org, and the claim role of the service token.
  const dashboardGrants = {
    ...store,
    grantsFor: async (subject: string) =>
      subject === SERVICE_ID ? [{ subject, role: Role.Service }] : access.grants.grantsFor(subject),
  }

  const pagesOn = (pages: Pick<AuthzAdminOptions, 'store' | 'listUsers'>) =>
    authzAdmin({
      ...pages,
      policy: KILN_POLICY,
      dashboardPolicy: KILN_POLICY,
      dashboardGrants,
      // Each authz route needs its own permission. The default of Benchdog maps authz.read to
      // flag.read, and the service role must not read the grants.
      can: (user, permission) => allowed(user, permission),
      principalFor: subject => principalFor({ id: subject }),
    })
  /**
   * The Access pages. Effective and Explain show the access that applies now. With an
   * `accessStore`, the other routes read and write the stored grants.
   */
  const accessPages = (): AuthzAdminHandler => {
    const now = pagesOn({ store })
    const given = deps.accessStore
    if (!given) return now
    const managed = pagesOn({
      store: managedStore(given, access.isOwner),
      listUsers: () => accessUsers(given),
    })
    return {
      ...managed,
      handle: (request, path, url, context) =>
        (/^\/(subjects\/|explain$)/.test(path) ? now : managed).handle(request, path, url, context),
    }
  }

  // CSRF: an unsafe request that signs in by the cookie needs the origin of the server. The rule
  // covers each path under /benchdog/: the admin API and the sign-out.
  app.use('/benchdog/*', async (c, next) => {
    if (
      UNSAFE.has(c.req.method) &&
      cookieSession(c.req.raw) !== null &&
      (own === null || c.req.header('origin') !== own)
    )
      throw new HTTPException(403, { message: 'Send this request from the dashboard' })
    await next()
  })

  app.all(
    `${API_PATH}/*`,
    benchdog({
      store: options.store,
      metrics: new KyselyMetricStore(deps.db as unknown as Kysely<MetricTables>),
      ...(options.observe
        ? { observe: options.observe, privacy: options.observe, sourceMaps: options.observe }
        : {}),
      environments: [{ name: environment }],
      basePath: API_PATH,
      backend: 'kiln',
      async authenticate(request) {
        const principal = await access.principalOf(request, { cookie: true })
        if (!principal) return null
        // Look up the user first, so the group `owners` reads a result of now (fail closed).
        if (principal.kind === 'user') await access.isOwner(principal.id).catch(() => false)
        return { id: principal.id }
      },
      // The role that GET /me shows. The permissions come from Authz (`authz.allows`).
      async roleFor(user, env) {
        if (await allowed(user, 'observe.admin', env)) return 'admin'
        if (await allowed(user, 'approval.approve', env)) return 'approver'
        if (await allowed(user, 'flag.write', env)) return 'editor'
        if (await allowed(user, 'flag.read', env)) return 'viewer'
        return null
      },
      // The Benchdog group `owners`: a sync predicate, so it reads the owners of the lookups of
      // the last 5 minutes in this process. `authenticate` looks up its own user first.
      groups: { owners: actor => access.knownOwner(actor.id) },
      audience: {
        groups: [
          {
            key: 'owners',
            description: 'The owners of Kiln, and the owners of the GitHub org',
          },
        ],
      },
      authz: accessPages(),
    }),
  )

  signInRoutes(app, deps)

  dashboardRoutes(app, deps.env.KILN_BENCHDOG_DASHBOARD_DIR ?? dashboardDir)
}
