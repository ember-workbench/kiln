// The HTTP routes of the Kiln server (Kiln Tracker PRD, "API"): GET /health, POST /session, the
// flags of Kiln (FR-2), Operate (FR-3, WI-6), the export (FR-13, WI-12) and the poll of the flag
// sources (a cron job).
// It logs the method, the path, the status and the time, and never a token or a body.
import type { AuthzStore } from '@benchdog-ts/authz'
import { verifyWebhookSignature } from '@benchdog-ts/core'
import { authz } from '@benchdog-ts/hono/authz'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { sql } from 'kysely'
import type { KilnDatabase } from '@kiln/db'
import { FlagControl, type Deployment, type FlagEnv } from '@kiln/flags'
import { defineValue, readValue, text } from '@kiln/github'
import { allowedOrigins, owners, publicOrigin, type ServerEnv } from './config.ts'
import { API_PATH, benchdogRoutes, benchdogStore, isBenchdogPath } from './benchdog-mount.ts'
import { cyclesAnswer } from './cycles.ts'
import { exportWorkspace } from './export.ts'
import { syncFlagIssues } from './flag-issues.ts'
import { githubUser } from './github.ts'
import { benchdogHook } from './benchdog-hook.ts'
import { pullRequestMove, signatureOk } from './hooks.ts'
import { KILN_METRICS, readMetricSamples } from '@kiln/flags/metrics'
import { BenchdogError } from './benchdog.ts'
import { benchdogOf, ControlError, kilnFlags, operateAnswer, runControl } from './operate.ts'
import { cronAllowed, pollFlags } from './poll.ts'
import { agentRoutes, type AgentTracker } from './agents.ts'
import { linearRoutes, type LinearTracker } from './linear-routes.ts'
import { memberRoutes, type MemberTracker } from './members.ts'
import { liveryRoutes } from './livery.ts'
import { connectionRoutes } from './connections.ts'
import { webhookRoutes } from './webhooks.ts'
import { searchIssues } from './search.ts'
import { createSession, findSession } from './sessions.ts'
import { createAccess, need, type Need } from './access.ts'
import { Permission } from './policy.ts'
import { OPS_TEAM, type Tracker } from './tracker.ts'

/** The body of POST /session (Kiln Tracker PRD, "API"). */
const SessionRequestValue = defineValue<{ token: string }>('session-request', { token: text() })

const NO_TOKEN = 'Send { "token": "<the GitHub token of the app>" }'

/** The GitHub token of the body, or a 400. */
function tokenOf(body: unknown): string {
  let token: string
  try {
    token = readValue(SessionRequestValue, body).value.token
  } catch {
    throw new HTTPException(400, { message: NO_TOKEN })
  }
  if (token.trim() === '') throw new HTTPException(400, { message: NO_TOKEN })
  return token
}

export interface ServerDeps {
  db: KilnDatabase
  env: ServerEnv
  /** The settings of the flag sources (`flagManifest` of @kiln/flags). */
  flagEnv: FlagEnv
  /** A read-only query on the database of Waffle, when KILN_WAFFLE_DATABASE_URL is set. */
  waffleQuery?: (sql: string) => Promise<unknown[]>
  /**
   * The store of Benchdog Authz: the grants are the one source of truth for the roles
   * (`pgAuthzStore` on the `pg` pool, plan D3).
   */
  grants: AuthzStore
  fetch: typeof globalThis.fetch
  /**
   * The tracker of the rooms: the GitHub hook (FR-15) and the Benchdog hook (FR-19, FR-20) write
   * their moves and issues through it.
   */
  tracker?: Pick<Tracker, 'movePullRequest' | 'releaseFlag' | 'fileOps'> &
    Partial<LinearTracker> &
    Partial<AgentTracker> &
    Partial<MemberTracker>
  /**
   * The production deployments of the repos, for the features with no flag (GET /cycles).
   * shortcut: no build sets it yet, so a feature with no flag stays in Wait. Record the
   * `deployment_status` events of the GitHub App when a team works with no flags.
   */
  deployments?: () => Promise<Deployment[]>
  now: () => number
  log: (line: string) => void
}

/**
 * The base URL of the admin API when KILN_BENCHDOG_URL is the Benchdog of this server
 * (`<KILN_PUBLIC_URL>/benchdog/api`), else null.
 */
function inProcessBase(deps: Pick<ServerDeps, 'env' | 'flagEnv'>): string | null {
  const own = publicOrigin(deps.env)
  const url = deps.flagEnv.KILN_BENCHDOG_URL?.replace(/\/+$/, '')
  return own && url === `${own}${API_PATH}` ? url : null
}

export function createApp(given: ServerDeps): Hono {
  const app = new Hono()
  const base = inProcessBase(given)
  // D9: the calls of Kiln to its own Benchdog go to `app.fetch`, so they never leave the process
  // and the service token stays in it. Each other URL goes to the fetch of the deps.
  const deps: ServerDeps = {
    ...given,
    fetch: async (input, init) => {
      const url = input instanceof Request ? input.url : String(input)
      if (base && (url === base || url.startsWith(`${base}/`) || url.startsWith(`${base}?`)))
        return app.fetch(new Request(input, init))
      return given.fetch(input, init)
    },
  }
  const origins = allowedOrigins(deps.env)
  const own = publicOrigin(deps.env)
  const access = createAccess({
    db: deps.db,
    store: deps.grants,
    owners: owners(deps.env),
    serviceToken: deps.flagEnv.KILN_BENCHDOG_TOKEN,
    now: deps.now,
  })
  const guard: Need = (c, permission, denied, team) => need(c, access, permission, denied, team)
  /** The deps of Operate, with the owners of the grants: the Benchdog group `owners`. */
  const operateOf = async () => ({ ...deps, owners: await access.owners() })

  /** The GitHub login of the session of the request, or null. */
  const loginOf = async (header: string | undefined): Promise<string | null> => {
    const session = /^Bearer (\S+)$/.exec(header ?? '')?.[1]
    return session ? ((await findSession(deps.db, session, deps.now()))?.id ?? null) : null
  }

  app.use(async (c, next) => {
    const started = deps.now()
    await next()
    deps.log(`${c.req.method} ${c.req.path} ${c.res.status} ${Math.max(0, deps.now() - started)}ms`)
  })
  // A browser sends its origin. The desktop main process sends none. On /benchdog/* only the
  // origin of the server itself may call: the dashboard is on the same origin.
  app.use(async (c, next) => {
    const origin = c.req.header('origin')
    const allowed = isBenchdogPath(c.req.path) ? (own ? [own] : []) : origins
    if (origin !== undefined && !allowed.includes(origin))
      return c.json({ error: 'This origin may not call the server' }, 403)
    await next()
  })
  // The routes of Kiln allow GET and POST from the origins of the apps, and PUT for the team
  // livery of the White label screen (TP-9). /benchdog/* has no CORS: the dashboard calls the
  // admin API from the same origin, with PUT, PATCH and DELETE too.
  const kilnCors = cors({
    origin: origins,
    allowMethods: ['GET', 'POST', 'PUT'],
    allowHeaders: ['content-type', 'authorization'],
  })
  app.use(async (c, next) => (isBenchdogPath(c.req.path) ? next() : kilnCors(c, next)))
  // The principal of each request for the guards: the Kiln session of the bearer header, or the
  // service token. A Kiln route reads no cookie.
  app.use(authz({ authz: access.authz, principal: c => access.principalOf(c.req.raw) }))

  app.get('/health', async c => {
    const { rows } = await sql<{ name: string }>`
      select name from kiln_migration order by name desc limit 1`.execute(deps.db)
    return c.json({ status: 'ok', migration: rows[0]?.name ?? null })
  })

  app.post('/session', async c => {
    const token = tokenOf(await c.req.json().catch(() => null))
    const user = await githubUser(deps.fetch, deps.env.KILN_GITHUB_API_URL, token)
    return c.json(await createSession(deps.db, user, deps.now()))
  })

  app.get('/flags', async c =>
    c.json(await kilnFlags(await operateOf(), await loginOf(c.req.header('authorization')))),
  )

  app.get('/operate', async c => {
    await need(c, access, Permission.OperateRead, 'Owners only')
    return c.json(await operateAnswer(await operateOf(), c.req.query('env')))
  })

  app.post('/operate/flags/:key/:control', async c => {
    const control = FlagControl.valueFor(c.req.param('control'))
    if (!control) return c.json({ error: 'No such control' }, 404)
    const login = await need(c, access, Permission.OperateWrite, 'Owners only')
    const environment = c.req.query('env') || deps.flagEnv.KILN_FLAGS_ENVIRONMENT
    const operate = await operateOf()
    try {
      await runControl(operate, environment, c.req.param('key'), control, login)
    } catch (error) {
      if (error instanceof ControlError) return c.json({ error: error.message }, error.status)
      throw error
    }
    return c.json(await operateAnswer(operate, environment))
  })

  // FR-18: the counters and timings of each flag variation, for the guards of Benchdog. With no
  // Benchdog, the server drops them.
  app.post('/metrics', async c => {
    const login = await loginOf(c.req.header('authorization'))
    if (login === null) throw new HTTPException(401, { message: 'Sign in first' })
    const samples = readMetricSamples(await c.req.json().catch(() => null))
    if (!samples) return c.json({ error: 'Send { "samples": [...] }, 1 to 500 good samples' }, 400)
    const benchdog = benchdogOf(deps)
    if (!benchdog) return c.body(null, 204)
    // A user may send samples only for the variations that the user gets, and only for the
    // metrics of the app, so a user cannot trip the guard of another rollout.
    const { flags } = await kilnFlags(await operateOf(), login)
    const own = (s: (typeof samples)[number]) =>
      KILN_METRICS.includes(s.metric) && flags[s.flag]?.variation === s.variation
    if (!samples.every(own))
      return c.json({ error: 'Send only the metrics of Kiln for your own variations' }, 400)
    try {
      await benchdog.metrics(deps.flagEnv.KILN_FLAGS_ENVIRONMENT, samples)
    } catch (error) {
      if (error instanceof BenchdogError) return c.json({ error: error.message }, 502)
      throw error
    }
    return c.body(null, 204)
  })

  // Tracker WI-13: the teams of the user, so the client knows which room `team:<KEY>` to join.
  app.get('/teams', async c => {
    const login = await loginOf(c.req.header('authorization'))
    if (login === null) throw new HTTPException(401, { message: 'Sign in first' })
    const rows = await deps.db
      .selectFrom('kiln_team_members')
      .select('team')
      .where('login', '=', login)
      // The app opens the first team, so the team of Benchdog (OPS, WI-18) goes last.
      .orderBy(sql`team = ${OPS_TEAM}`)
      .orderBy('team')
      .execute()
    return c.json({ teams: rows.map(row => row.team) })
  })

  // WI-21 (FR-22): the search of the palette across the teams of the user, on the projection.
  app.post('/scribe/search-results', async c => {
    const login = await loginOf(c.req.header('authorization'))
    if (login === null) throw new HTTPException(401, { message: 'Sign in first' })
    const rows = await deps.db
      .selectFrom('kiln_team_members')
      .select('team')
      .where('login', '=', login)
      .execute()
    return searchIssues(
      deps.db,
      login,
      rows.map(row => row.team),
    )(c.req.raw)
  })

  // WI-32 (FR-32 to FR-36): the feature cycles of a team of the user. With no `team`, the first
  // team, in the order of GET /teams.
  app.get('/cycles', async c => {
    const login = await loginOf(c.req.header('authorization'))
    if (login === null) throw new HTTPException(401, { message: 'Sign in first' })
    const notIn = 'You are not in this team'
    // With no `team`, the first team of the rooms of the user. The grant decides in each case.
    const team =
      c.req.query('team') ??
      (
        await deps.db
          .selectFrom('kiln_team_members')
          .select('team')
          .where('login', '=', login)
          .orderBy(sql`team = ${OPS_TEAM}`)
          .orderBy('team')
          .executeTakeFirst()
      )?.team
    if (team === undefined) throw new HTTPException(403, { message: notIn })
    await need(c, access, Permission.CycleRead, notIn, team)
    return c.json(await cyclesAnswer(deps, team))
  })

  // FR-13: each record of the workspace, from the projection, and each document snapshot.
  app.get('/export', async c => {
    await need(c, access, Permission.WorkspaceExport, 'Owners only')
    return c.json(await exportWorkspace(deps.db))
  })

  app.get('/cron/flags', async c => {
    if (!cronAllowed(c.req.header('authorization'), deps.env.CRON_SECRET))
      return c.json({ error: 'Only the cron job of Vercel may poll' }, 401)
    const polled = await pollFlags(deps)
    return c.json(
      deps.tracker
        ? { ...polled, ...(await syncFlagIssues(await operateOf(), deps.tracker)) }
        : polled,
    )
  })

  // FR-15: the `pull_request` webhook of the Kiln GitHub App moves the issues of the team.
  app.post('/hooks/github', async c => {
    const body = await c.req.text()
    const secret = deps.env.KILN_GITHUB_WEBHOOK_SECRET
    if (!signatureOk(body, c.req.header('x-hub-signature-256'), secret))
      return c.json({ error: 'The signature of GitHub is wrong' }, 401)
    const event = c.req.header('x-github-event') ?? '-'
    // The PRD logs each hook with its result: the delivery, the event and the keys, no content.
    const done = (what: string, result: { moved: string[] }) => {
      const moved = result.moved.join(', ') || 'none'
      deps.log(`github hook ${c.req.header('x-github-delivery') ?? '-'} ${what}: moved ${moved}`)
      return c.json(result)
    }
    if (event !== 'pull_request' || !deps.tracker) return done(event, { moved: [] })
    let move
    try {
      move = pullRequestMove(JSON.parse(body), deps.now())
    } catch {
      return c.json({ error: 'Kiln cannot read the pull request event' }, 400)
    }
    const what = `${event} ${move.action} ${move.pr.repo}#${move.pr.number}`
    return done(what, move.step ? await deps.tracker.movePullRequest(move) : { moved: [] })
  })

  // FR-19 and FR-20: the audit sink of Benchdog posts each entry of its audit log.
  app.post('/hooks/benchdog', async c => {
    const body = await c.req.text()
    const signature = c.req.header('x-benchdog-signature')
    const secret = deps.env.KILN_BENCHDOG_WEBHOOK_SECRET
    // With no secret or no signature, Kiln refuses the entry before it checks anything.
    if (!secret || !signature || !(await verifyWebhookSignature(body, signature, secret)))
      return c.json({ error: 'The signature of Benchdog is wrong' }, 401)
    const result = await benchdogHook(body, { ...deps, owners: await access.owners() })
    return result ? c.json(result) : c.json({ error: 'Kiln cannot read the audit entry' }, 400)
  })

  // The Benchdog admin API and the dashboard (D1 to D3).
  benchdogRoutes(app, deps, { access, store: benchdogStore(deps, access) })

  // FR-27 (WI-24): Linear-backed teams, the webhook of Linear and the imports.
  linearRoutes(app, deps, { loginOf, need: guard })

  // FR-28 (WI-25): the agent tokens of the owners and the MCP tools of an agent.
  agentRoutes(app, deps, { need: guard })
  memberRoutes(app, deps, { loginOf, need: guard })
  webhookRoutes(app, deps, { loginOf, need: guard })
  // The team livery of the White label screen (TP-9).
  liveryRoutes(app, deps, { loginOf, need: guard })
  // The Connections settings: remove an install of the Kiln GitHub App, or the grant of the user.
  connectionRoutes(app, deps, { loginOf })

  app.notFound(c => c.json({ error: 'No such route' }, 404))
  app.onError((error, c) =>
    error instanceof HTTPException
      ? c.json({ error: error.message }, error.status)
      : c.json({ error: 'The server failed' }, 500),
  )
  return app
}
