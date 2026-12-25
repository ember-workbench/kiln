// The routes of Linear-backed teams and of the imports (Kiln Tracker FR-27, WI-24):
//
// - POST /teams/:team/linear (owners): links the team to a Linear team, with a Linear API key.
// - POST /teams/:team/linear/issues/:id (members): an edit goes to Linear first, then the server
//   writes the answer of Linear into the team document.
// - POST /hooks/linear: the webhook of Linear. The server reads the issue again from Linear.
// - POST /teams/:team/import (owners): the pages of an export of Linear, Jira or GitHub Issues.
//
// A write to Linear has no rollback. The PR of WI-24 gives the steps of a test on a scratch
// Linear workspace.
import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { anyJson, defineValue, list, readValue, text, UnreadableAnswer } from '@kiln/github'
import { DocRefused, FIELDS, Priority, type ImportSource } from '@kiln/tracker-docs'
import type { ServerDeps } from './app.ts'
import { importedIssues } from './imports.ts'
import {
  LINEAR_HOOK_WINDOW_MS,
  LinearClient,
  LinearError,
  LinearHookValue,
  linearHookOk,
  linearPriority,
  linearStates,
  openToken,
  sealToken,
  type LinearEdit,
} from './linear.ts'
import { teamParam } from './members.ts'
import { WORKSPACE, type Tracker } from './tracker.ts'
import type { Need } from './access.ts'
import { Permission } from './policy.ts'

export type LinearTracker = Pick<
  Tracker,
  'linkLinear' | 'mirrorLinear' | 'removeLinear' | 'importIssues' | 'linearBacked'
>

interface Guards {
  loginOf: (header: string | undefined) => Promise<string | null>
  need: Need
}

const LinkValue = defineValue<{ linearTeam: string; token: string }>('linear-link-request', {
  linearTeam: text(),
  token: text(),
})
const EditValue = defineValue<{ field: string; value: unknown }>('linear-edit-request', {
  field: text(),
  value: anyJson(),
})
const ImportValue = defineValue<{ source: string; pages: unknown[] }>('import-request', {
  source: text(),
  pages: list(anyJson()),
})

const SOURCES: readonly ImportSource[] = ['linear', 'jira', 'github']

/** The body of a request as a Millwork value, or a 400 with `words`. */
async function bodyOf<W>(req: Request, cls: Parameters<typeof readValue<W>>[0], words: string) {
  try {
    return readValue(cls, await req.json()).value as W
  } catch {
    throw new HTTPException(400, { message: words })
  }
}

type Hook = NonNullable<ReturnType<typeof hookOf>>

/** The issue event of a verified delivery, or null for an event of another shape. */
function hookOf(body: string) {
  try {
    return readValue(LinearHookValue, JSON.parse(body)).value
  } catch {
    return null
  }
}

/** The edit of Linear for one field of Kiln, or null when Linear does not take it from Kiln. */
function editOf(field: string, value: unknown): LinearEdit | null {
  switch (field) {
    case 'title':
      return FIELDS.title(value) ? { title: value as string } : null
    case 'state':
      return FIELDS.state(value) ? { stateId: value as string } : null
    case 'priority': {
      const priority = typeof value === 'string' ? Priority.valueFor(value) : undefined
      return priority ? { priority: linearPriority(priority) } : null
    }
    default:
      return null
  }
}

export function linearRoutes(app: Hono, deps: ServerDeps, guards: Guards): void {
  const tracker = () => {
    if (!deps.tracker?.linearBacked)
      throw new HTTPException(503, { message: 'The server has no tracker' })
    return deps.tracker as LinearTracker
  }
  const client = (token: string) =>
    new LinearClient(token, { fetch: deps.fetch, url: deps.env.KILN_LINEAR_API_URL })
  const sealKey = () => {
    const key = deps.env.KILN_LINEAR_TOKEN_KEY
    if (!key) throw new HTTPException(503, { message: 'Set KILN_LINEAR_TOKEN_KEY first' })
    return key
  }
  /** Linear refused: a 502 with the words of Linear. */
  const linear = async <T>(call: () => Promise<T>): Promise<T> => {
    try {
      return await call()
    } catch (error) {
      if (error instanceof LinearError) throw new HTTPException(502, { message: error.message })
      if (error instanceof UnreadableAnswer)
        throw new HTTPException(502, { message: 'Kiln cannot read the answer of Linear' })
      throw error
    }
  }
  const linkOf = (column: 'team' | 'linear_team', value: string) =>
    deps.db.selectFrom('kiln_linear_links').selectAll().where(column, '=', value).executeTakeFirst()

  app.post('/teams/:team/linear', async c => {
    const by = await guards.need(c, Permission.LinearLink, 'Owners only', c.req.param('team'))
    const team = teamParam(c.req.param('team'))
    const key = sealKey()
    // A team of Kiln has keys of the ledger: two sources for one team lose edits (DEC-5).
    const kilnTeam = await deps.db
      .selectFrom('key_teams')
      .select('team')
      .where('workspace', '=', WORKSPACE)
      .where('team', '=', team)
      .executeTakeFirst()
    if (kilnTeam)
      throw new HTTPException(409, { message: 'This team has issues of Kiln. Link a new team.' })
    const body = await bodyOf<{ linearTeam: string; token: string }>(
      c.req.raw,
      LinkValue,
      'Send { "linearTeam": "<the ID of the Linear team>", "token": "<a Linear API key>" }',
    )
    const linearClient = client(body.token)
    const linearTeam = await linear(() => linearClient.team(body.linearTeam))
    const other = await linkOf('linear_team', linearTeam.id)
    if (other && other.team !== team)
      throw new HTTPException(409, { message: `This Linear team backs ${other.team} already` })
    const issues = await linear(() => linearClient.issues(linearTeam.id))
    await tracker().linkLinear(team, {
      linearTeam: linearTeam.id,
      name: linearTeam.name,
      states: linearStates(linearTeam),
      issues,
      sealed: sealToken(body.token, key),
      by,
    })
    deps.log(`linear: ${by} linked ${team} to ${linearTeam.key}, ${issues.length} issues`)
    return c.json({ team, linear: linearTeam.key, issues: issues.length })
  })

  app.post('/teams/:team/linear/issues/:id', async c => {
    const login = await guards.loginOf(c.req.header('authorization'))
    if (login === null) throw new HTTPException(401, { message: 'Sign in first' })
    const team = teamParam(c.req.param('team'))
    // A guest only reads (FR-29): it edits no issue of Linear.
    await guards.need(c, Permission.LinearEdit, 'Owners, admins and members of the team only', team)
    const link = await linkOf('team', team)
    if (!link) throw new HTTPException(409, { message: 'Linear does not back this team' })
    const id = c.req.param('id')
    // Only an issue of this team: the Linear key of the team can edit each issue of Linear.
    const known = await deps.db
      .selectFrom('tracker_issues')
      .select('issue')
      .where('team', '=', team)
      .where('issue', '=', id)
      .executeTakeFirst()
    if (!known) throw new HTTPException(404, { message: 'This team has no such issue' })
    const body = await bodyOf<{ field: string; value: unknown }>(
      c.req.raw,
      EditValue,
      'Send { "field": "<title, state or priority>", "value": <the value> }',
    )
    const edit = editOf(body.field, body.value)
    if (!edit)
      throw new HTTPException(400, {
        message: 'Kiln sends only the title, the state and the priority to Linear',
      })
    const key = sealKey()
    const issue = await linear(() => client(openToken(link.token, key)).update(id, edit))
    const keyNow = await tracker().mirrorLinear(team, issue)
    deps.log(`linear: ${login} sent ${body.field} of ${keyNow}`)
    return c.json({ key: keyNow })
  })

  /**
   * An issue that moved to another Linear team leaves the Kiln team that mirrors it. Else a
   * member of the old team can still send edits to it. Gives the ID of an issue that left.
   */
  const leaveOldTeam = async ({ data }: Hook): Promise<string[]> => {
    const old = await deps.db
      .selectFrom('tracker_issues as i')
      .innerJoin('kiln_linear_links as l', 'l.team', 'i.team')
      .select(['i.team', 'l.linear_team'])
      .where('i.workspace', '=', WORKSPACE)
      .where('i.issue', '=', data.id)
      .executeTakeFirst()
    if (!old || old.linear_team === data.teamId) return []
    await tracker().removeLinear(old.team, data.id)
    return [data.id]
  }

  /** Writes the issue of the event into the team that Linear backs. Gives what it wrote. */
  const mirror = async (hook: Hook, link: { team: string; token: string }): Promise<string[]> => {
    const { id } = hook.data
    if (hook.action === 'remove') {
      await tracker().removeLinear(link.team, id)
      return [id]
    }
    // The payload is not the GraphQL answer: read the issue again, with the fields of Kiln.
    const linearClient = client(openToken(link.token, sealKey()))
    const issue = await linear(() => linearClient.issue(id))
    if (issue.id !== id) return []
    const key = await tracker().mirrorLinear(link.team, issue)
    deps.log(`linear hook: ${hook.action} ${key}`)
    return [key]
  }

  app.post('/hooks/linear', async c => {
    const body = await c.req.text()
    if (!linearHookOk(body, c.req.header('linear-signature'), deps.env.KILN_LINEAR_WEBHOOK_SECRET))
      return c.json({ error: 'The signature of Linear is wrong' }, 401)
    const hook = hookOf(body)
    // A verified event of another kind (a comment, a project) has another data shape.
    if (!hook) return c.json({ mirrored: [] })
    if (Math.abs(deps.now() - hook.webhookTimestamp) > LINEAR_HOOK_WINDOW_MS)
      return c.json({ error: 'The delivery of Linear is too old' }, 401)
    if (hook.type !== 'Issue') return c.json({ mirrored: [] })
    const left = await leaveOldTeam(hook)
    const link = hook.data.teamId ? await linkOf('linear_team', hook.data.teamId) : undefined
    return c.json({ mirrored: link ? await mirror(hook, link) : left })
  })

  app.post('/teams/:team/import', async c => {
    const by = await guards.need(c, Permission.TeamImport, 'Owners only', c.req.param('team'))
    const team = teamParam(c.req.param('team'))
    const body = await bodyOf<{ source: string; pages: unknown[] }>(
      c.req.raw,
      ImportValue,
      'Send { "source": "linear", "jira" or "github", "pages": [<the pages of the export>] }',
    )
    const source = SOURCES.find(s => s === body.source)
    if (!source) throw new HTTPException(400, { message: 'The source is linear, jira or github' })
    if (await tracker().linearBacked(team))
      throw new HTTPException(409, { message: 'Linear backs this team: import into another team' })
    const unreadable = () =>
      new HTTPException(400, { message: `Kiln cannot read a page of ${source}` })
    let issues
    try {
      issues = importedIssues(source, body.pages)
    } catch {
      throw unreadable()
    }
    const report = await tracker()
      .importIssues(team, source, issues)
      // An issue with no title, or with a time that is no time: the import wrote nothing.
      .catch((error: unknown) => {
        throw error instanceof DocRefused ? unreadable() : error
      })
    await deps.db
      .insertInto('kiln_team_members')
      .values({ team, login: by })
      .onConflict(conflict => conflict.columns(['team', 'login']).doNothing())
      .execute()
    deps.log(`import: ${by} imported ${issues.length} issues of ${source} into ${team}`)
    return c.json(report)
  })
}
