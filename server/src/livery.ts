// The team livery of the White label screen (three-pane plan TP-8 and TP-9, ADR-0012). The team is
// `?team=KEY`, or the first team of the user, in the order of GET /teams. GET is for each role of
// the team (`kiln.livery.read`). PUT is for the owners and the admins of the team
// (`kiln.livery.write`), and refuses a bad value with 422. Benchdog Authz decides each guard.
import type { Context, Hono, MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { sql } from 'kysely'
import { readValue } from '@kiln/github'
import { LIVERY_PATH, LiveryValue, readLivery, type LiveryPart } from '@kiln/stacks'
import type { ServerDeps } from './app.ts'
import { ADMINS_ONLY, teamParam, type Guards } from './members.ts'
import { Permission } from './policy.ts'
import { OPS_TEAM } from './tracker.ts'

const NOT_IN_TEAM = 'You are not in this team'

const BAD =
  'Send { "name", "accent": "#rrggbb", "paper": "#rrggbb", "accentDark"?, "logo"?, "builtOnKiln"? }'

const isObject = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw)

/** The livery of a PUT body, or a 422. Each key must read, so Kiln keeps no part of a bad value. */
function liveryOf(body: unknown): { livery: LiveryPart; builtOnKiln: boolean } {
  if (!isObject(body)) throw new HTTPException(422, { message: BAD })
  const { builtOnKiln = true, ...raw } = body
  if (typeof builtOnKiln !== 'boolean') throw new HTTPException(422, { message: BAD })
  try {
    readValue(LiveryValue, raw)
  } catch {
    throw new HTTPException(422, { message: BAD })
  }
  // readLivery also drops a logo that is not a safe SVG or a small PNG.
  const livery = readLivery(raw)
  const given = Object.keys(raw).filter(key => raw[key] !== undefined)
  const complete = ['name', 'accent', 'paper'].every(key => key in livery)
  if (!complete || given.some(key => !(key in livery)))
    throw new HTTPException(422, { message: BAD })
  return { livery, builtOnKiln }
}

export function liveryRoutes(app: Hono, deps: ServerDeps, guards: Guards): void {
  /**
   * The team of the request: `?team`, else the first team of the user in the order of GET /teams.
   * The guard of the route then checks the grant of the user in that team.
   */
  const teamOf = async (login: string, asked: string | undefined): Promise<string> => {
    if (asked !== undefined) return teamParam(asked)
    const first = await deps.db
      .selectFrom('kiln_team_members')
      .select('team')
      .where('login', '=', login)
      .orderBy(sql`team = ${OPS_TEAM}`)
      .orderBy('team')
      .executeTakeFirst()
    if (!first) throw new HTTPException(403, { message: NOT_IN_TEAM })
    return first.team
  }

  app.get(LIVERY_PATH, async c => {
    const login = await guards.loginOf(c.req.header('authorization'))
    if (login === null) throw new HTTPException(401, { message: 'Sign in first' })
    const team = await teamOf(login, c.req.query('team'))
    await guards.need(c, Permission.LiveryRead, NOT_IN_TEAM, team)
    const row = await deps.db
      .selectFrom('kiln_team_liveries')
      .select(['livery', 'built_on_kiln'])
      .where('team', '=', team)
      .executeTakeFirst()
    if (!row) return c.json({ error: 'The team has no livery' }, 404)
    return c.json({ ...readLivery(JSON.parse(row.livery)), builtOnKiln: row.built_on_kiln })
  })

  // A logo is 100 KB or less (MAX_LOGO of @kiln/stacks), so a larger body is not a livery.
  const limit = bodyLimit({
    maxSize: 150 * 1024,
    onError: c => c.json({ error: 'A livery is 150 KB or less' }, 413),
  })
  /** The writer of each PUT, from its guard to its handler. */
  const writers = new WeakMap<Context, { login: string; team: string }>()
  // The guard runs before the body limit. The limit makes a new request, and Benchdog Authz keeps
  // the principal on the first request. So a person who may not write gets 403, not 413.
  const writer: MiddlewareHandler = async (c, next) => {
    const login = await guards.loginOf(c.req.header('authorization'))
    if (login === null) throw new HTTPException(401, { message: 'Sign in first' })
    const team = await teamOf(login, c.req.query('team'))
    await guards.need(c, Permission.LiveryWrite, ADMINS_ONLY, team)
    writers.set(c, { login, team })
    await next()
  }
  app.put(LIVERY_PATH, writer, limit, async c => {
    const by = writers.get(c)
    if (!by) throw new HTTPException(401, { message: 'Sign in first' })
    const { login, team } = by
    const { livery, builtOnKiln } = liveryOf(await c.req.json().catch(() => null))
    const row = {
      team,
      livery: JSON.stringify(livery),
      built_on_kiln: builtOnKiln,
      updated_by: login,
      updated_at: new Date(deps.now()),
    }
    await deps.db
      .insertInto('kiln_team_liveries')
      .values(row)
      .onConflict(conflict =>
        conflict.column('team').doUpdateSet({
          livery: row.livery,
          built_on_kiln: row.built_on_kiln,
          updated_by: row.updated_by,
          updated_at: row.updated_at,
        }),
      )
      .execute()
    deps.log(`livery ${team} by ${login}`)
    return c.json({ ...livery, builtOnKiln })
  })
}
