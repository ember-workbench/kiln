// Linear-backed teams and imports on the server (Kiln Tracker FR-27, WI-24): the link, the edit
// that goes to Linear first, the webhook of Linear and the imports with their old keys. Each
// answer of Linear is recorded. No test calls Linear.
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryServerBus } from '@dovetail-ts/server'
import { PostgresDocPersistence } from '@dovetail-ts/server/postgres'
import { PostgresKeyLedger, type KilnDatabase } from '@kiln/db'
import { ActorKind, Backing, Priority, TeamDoc, TEAM_DOC, type Author } from '@kiln/tracker-docs'
import { createApp } from '../src/app.ts'
import { createSession } from '../src/sessions.ts'
import { loadDoc, Tracker, WORKSPACE } from '../src/tracker.ts'
import {
  addMembers,
  addOwners,
  ENV,
  json,
  migratedDatabase,
  serverDeps,
  T0,
  testGrants,
} from './support.ts'

const answer = (name: string) =>
  JSON.parse(readFileSync(new URL(`./answers/${name}`, import.meta.url), 'utf8')) as Record<
    string,
    unknown
  >

const LINEAR_TEAM = '9cfb482a-81e3-4154-b5b9-2c805e70a02d'
const ENG_1 = '2174add1-f7c8-44e3-bbf3-2d60b5ea8bc9'
const DONE = '5f0e0d4c-1b2a-4c3d-8e9f-0a1b2c3d4e04'
const HOOK_SECRET = 'It is the signing secret of the Linear webhook'
const SOURCE = {
  ...ENV,
  KILN_LINEAR_TOKEN_KEY: Buffer.alloc(32, 7).toString('base64'),
  KILN_LINEAR_WEBHOOK_SECRET: HOOK_SECRET,
}
const joe: Author = { actor: { kind: ActorKind.Person, id: 'joe' }, at: T0, origin: 'joe' }

describe('Linear-backed teams and imports', () => {
  let db: KilnDatabase
  let docs: PostgresDocPersistence
  let tracker: Tracker
  let logs: string[]

  beforeEach(async () => {
    const database = await migratedDatabase()
    db = database.db
    await addOwners('joe')
    docs = new PostgresDocPersistence(database.pglite)
    logs = []
    tracker = new Tracker({
      grants: testGrants(),
      db,
      docs,
      bus: new MemoryServerBus(),
      now: () => T0,
      log: line => void logs.push(line),
    })
  }, 30_000)

  /** The server with a fake fetch on `answers`, and a session of `login`. */
  async function server(
    answers: unknown[],
    login = 'joe',
    source: Record<string, string> = SOURCE,
  ) {
    const made = serverDeps(
      db,
      answers.map(a => json(a)),
      source,
    )
    const { session } = await createSession(db, { login, node_id: `U_${login}` }, T0)
    const app = createApp({ ...made.deps, tracker })
    const call = (method: string, path: string, body?: unknown, headers = {}) =>
      app.fetch(
        new Request(`https://kiln-server.vercel.app${path}`, {
          method,
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${session}`,
            ...headers,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      )
    return { call, app, sent: made.sent, logs: made.logs }
  }

  const stored = async (team = 'ENG') => new TeamDoc(await loadDoc(docs, `team:${team}`, TEAM_DOC))

  async function link() {
    const { call, sent } = await server([
      answer('linear/team.json'),
      answer('linear/issues-1.json'),
      answer('linear/issues-2.json'),
    ])
    const res = await call('POST', '/teams/ENG/linear', {
      linearTeam: LINEAR_TEAM,
      token: 'lin_api_secret',
    })
    return { res, sent }
  }

  describe('POST /teams/:team/linear', () => {
    it('links the team, mirrors each issue, and keeps the key sealed', async () => {
      const { res, sent } = await link()
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ team: 'ENG', linear: 'ENG', issues: 3 })
      expect(sent.map(s => s.headers['authorization'])).toEqual([
        'lin_api_secret',
        'lin_api_secret',
        'lin_api_secret',
      ])
      const doc = await stored()
      expect(doc.team().backing).toBe(Backing.Linear)
      expect(doc.issues().issues.map(i => i.key)).toEqual(['ENG-1', 'ENG-2', 'ENG-3'])
      const row = await db.selectFrom('kiln_linear_links').selectAll().executeTakeFirstOrThrow()
      expect(row).toMatchObject({ team: 'ENG', linear_team: LINEAR_TEAM, linked_by: 'joe' })
      expect(row.token).not.toContain('lin_api_secret')
      // The owner joins the room of the team.
      const member = await db.selectFrom('kiln_team_members').selectAll().execute()
      expect(member).toEqual([{ team: 'ENG', login: 'joe', role: 'member' }])
      // The ledger gives no key in a Linear-backed team: the key is the identifier of Linear.
      expect(await new PostgresKeyLedger(db, WORKSPACE).prefixes()).toEqual([])
    })

    it('refuses a team that has keys of Kiln already', async () => {
      await new PostgresKeyLedger(db, WORKSPACE).createTeam('ENG', 'ENG')
      const { call, sent } = await server([])
      const res = await call('POST', '/teams/ENG/linear', { linearTeam: 'x', token: 'y' })
      expect(res.status).toBe(409)
      expect(sent).toEqual([])
    })

    it('refuses a Linear team that backs another team of Kiln already', async () => {
      await link()
      const { call } = await server([
        answer('linear/team.json'),
        answer('linear/issues-1.json'),
        answer('linear/issues-2.json'),
      ])
      const res = await call('POST', '/teams/ENG2/linear', {
        linearTeam: LINEAR_TEAM,
        token: 'lin_api_secret',
      })
      expect(res.status).toBe(409)
      expect((await stored('ENG2')).issues().issues).toEqual([])
    })

    it('is for the owners only', async () => {
      const { call } = await server([], 'ana')
      const res = await call('POST', '/teams/ENG/linear', { linearTeam: 'x', token: 'y' })
      expect(res.status).toBe(403)
    })

    it('needs the key that seals the Linear key', async () => {
      const { KILN_LINEAR_TOKEN_KEY: _, ...source } = SOURCE
      const { call } = await server([], 'joe', source)
      const res = await call('POST', '/teams/ENG/linear', { linearTeam: 'x', token: 'y' })
      expect(res.status).toBe(503)
    })

    it('answers 502 when the server cannot reach Linear', async () => {
      // With no recorded answer, the fetch of the test throws, as a network that is down.
      const { call } = await server([])
      const res = await call('POST', '/teams/ENG/linear', { linearTeam: 'x', token: 'y' })
      expect(res.status).toBe(502)
      expect(await res.json()).toEqual({ error: 'Linear did not answer' })
    })

    it('answers 502 with the words of Linear when Linear refuses the key', async () => {
      const { call } = await server([answer('linear/errors.json')])
      const res = await call('POST', '/teams/ENG/linear', { linearTeam: 'x', token: 'bad' })
      expect(res.status).toBe(502)
      expect(await res.json()).toEqual({
        error: 'Linear: Authentication required, not authenticated',
      })
    })
  })

  describe('POST /teams/:team/linear/issues/:id', () => {
    it('sends the title to Linear first, then writes it into the team document', async () => {
      await link()
      await addMembers(db, [{ team: 'ENG', login: 'ana' }])
      const { call, sent } = await server([answer('linear/issue-update.json')], 'ana')
      const res = await call('POST', `/teams/ENG/linear/issues/${ENG_1}`, {
        field: 'title',
        value: 'Mirror the team',
      })
      expect(res.status).toBe(200)
      expect(sent.length).toBe(1)
    })

    it('refuses an estimate: Linear keeps points, and Kiln estimates in days (D3)', async () => {
      await link()
      await addMembers(db, [{ team: 'ENG', login: 'ana' }])
      const { call, sent } = await server([], 'ana')
      const res = await call('POST', `/teams/ENG/linear/issues/${ENG_1}`, {
        field: 'estimate',
        value: { min: 5, median: 8, max: 13 },
      })
      expect([res.status, await res.json()]).toEqual([
        400,
        { error: 'Kiln sends only the title, the state and the priority to Linear' },
      ])
      expect(sent).toEqual([])
    })

    it('refuses a user who is not in the team', async () => {
      await link()
      const { call } = await server([], 'bo')
      const res = await call('POST', `/teams/ENG/linear/issues/${ENG_1}`, {
        field: 'title',
        value: 'x',
      })
      expect(res.status).toBe(403)
    })

    it('refuses a guest of the team, and sends nothing to Linear (FR-29)', async () => {
      await link()
      await addMembers(db, [{ team: 'ENG', login: 'gus', role: 'guest' }])
      const { call, sent } = await server([], 'gus')
      const res = await call('POST', `/teams/ENG/linear/issues/${ENG_1}`, {
        field: 'title',
        value: 'x',
      })
      expect([res.status, await res.json()]).toEqual([
        403,
        { error: 'Owners, admins and members of the team only' },
      ])
      expect(sent).toEqual([])
    })

    it('refuses an issue of another team, and sends nothing to Linear', async () => {
      await link()
      const { call, sent } = await server([])
      const res = await call(
        'POST',
        '/teams/ENG/linear/issues/00000000-0000-4000-8000-000000000001',
        { field: 'title', value: 'x' },
      )
      expect(res.status).toBe(404)
      expect(sent).toEqual([])
    })

    it('refuses a field that Linear does not take from Kiln', async () => {
      await link()
      const { call } = await server([])
      const res = await call('POST', `/teams/ENG/linear/issues/${ENG_1}`, {
        field: 'labels',
        value: [],
      })
      expect(res.status).toBe(400)
    })
  })

  describe('POST /hooks/linear', () => {
    const delivery = (at: number) => {
      const body = JSON.stringify({
        ...answer('linear/webhook-issue-update.json'),
        webhookTimestamp: at,
      })
      const signature = createHmac('sha256', HOOK_SECRET).update(body).digest('hex')
      return { body, signature }
    }
    const post = (
      app: Awaited<ReturnType<typeof server>>['app'],
      body: string,
      signature: string,
    ) =>
      app.fetch(
        new Request('https://kiln-server.vercel.app/hooks/linear', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'linear-signature': signature },
          body,
        }),
      )

    it('reads the issue again from Linear, and mirrors its move', async () => {
      await link()
      const { app } = await server([answer('linear/issue.json')])
      const { body, signature } = delivery(T0)
      const res = await post(app, body, signature)
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ mirrored: ['ENG-1'] })
      const doc = await stored()
      expect(doc.issue(ENG_1)!.state).toBe(DONE)
      expect(doc.history(ENG_1).at(-1)!.actor.kind).toBe(ActorKind.Linear)
    })

    it('refuses a wrong signature and an old delivery', async () => {
      await link()
      const { app } = await server([])
      const { body } = delivery(T0)
      expect((await post(app, body, 'ab'.repeat(32))).status).toBe(401)
      const old = delivery(T0 - 120_000)
      expect((await post(app, old.body, old.signature)).status).toBe(401)
    })

    it('deletes an issue that Linear removed', async () => {
      await link()
      const { app } = await server([])
      const body = JSON.stringify({
        ...answer('linear/webhook-issue-update.json'),
        action: 'remove',
        webhookTimestamp: T0,
      })
      const signature = createHmac('sha256', HOOK_SECRET).update(body).digest('hex')
      const res = await post(app, body, signature)
      expect(await res.json()).toEqual({ mirrored: [ENG_1] })
      expect((await stored()).issue(ENG_1)).toBeNull()
    })

    it('deletes an issue that moved to a Linear team that no Kiln team links', async () => {
      await link()
      const { app, sent } = await server([])
      const hook = answer('linear/webhook-issue-update.json')
      const body = JSON.stringify({
        ...hook,
        data: { ...(hook.data as object), teamId: 'a0c4d9e2-5b1f-4e8a-9c3d-7f6e5d4c3b2a' },
        webhookTimestamp: T0,
      })
      const signature = createHmac('sha256', HOOK_SECRET).update(body).digest('hex')
      const res = await post(app, body, signature)
      expect(await res.json()).toEqual({ mirrored: [ENG_1] })
      expect((await stored()).issue(ENG_1)).toBeNull()
      // Kiln sends no edit to Linear for an issue of another Linear team.
      expect(sent).toHaveLength(0)
    })

    it.each([
      ['an event of another kind', { type: 'Project' }],
      ['an issue with no team', { data: { id: 'x', teamId: null } }],
    ])('writes nothing for %s', async (_, change) => {
      await link()
      const { app, sent } = await server([])
      const body = JSON.stringify({
        ...answer('linear/webhook-issue-update.json'),
        ...change,
        webhookTimestamp: T0,
      })
      const signature = createHmac('sha256', HOOK_SECRET).update(body).digest('hex')
      expect(await (await post(app, body, signature)).json()).toEqual({ mirrored: [] })
      expect(sent).toHaveLength(0)
      expect((await stored()).issue(ENG_1)).not.toBeNull()
    })

    it('writes nothing when Linear answers with another issue', async () => {
      await link()
      const other = structuredClone(answer('linear/issue.json')) as {
        data: { issue: { id: string } }
      }
      other.data.issue.id = '00000000-0000-4000-8000-000000000001'
      const { app } = await server([other])
      const { body, signature } = delivery(T0)
      expect(await (await post(app, body, signature)).json()).toEqual({ mirrored: [] })
      expect((await stored()).issue(ENG_1)!.state).not.toBe(DONE)
    })

    it('writes nothing for a team that no Kiln team links', async () => {
      const { app } = await server([])
      const { body, signature } = delivery(T0)
      const res = await post(app, body, signature)
      expect(await res.json()).toEqual({ mirrored: [] })
    })
  })

  describe('a room of a Linear-backed team', () => {
    it('refuses the text of an issue from a person', async () => {
      await link()
      const context = { user: { id: 'joe', nodeId: 'U_joe' }, session: 's', room: 'team:ENG' }
      expect(
        await tracker.validateUpdate(new Uint8Array(), { ...context, doc: `issue:${ENG_1}` }),
      ).toBe(false)
    })
  })

  describe('POST /teams/:team/import', () => {
    async function kilnTeam() {
      const handle = await loadDoc(docs, 'team:KLN', TEAM_DOC)
      new TeamDoc(handle).createTeam({ name: 'Kiln' }, joe)
      await tracker.docs.append(
        'team:KLN',
        TEAM_DOC,
        Buffer.from(handle.encodeUpdate()).toString('base64'),
      )
      await tracker.idle()
    }

    it('imports a Jira page with keys of Kiln, and each old key as an alias', async () => {
      await kilnTeam()
      const { call } = await server([])
      const res = await call('POST', '/teams/KLN/import', {
        source: 'jira',
        pages: [answer('jira-search.json')],
      })
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({
        created: ['PROJ-7', 'PROJ-8'],
        changed: [],
        same: [],
        aliases: ['PROJ-7', 'PROJ-8'],
        refused: [],
      })
      const doc = await stored('KLN')
      expect(doc.issues().issues.map(i => i.key)).toEqual(['KLN-1', 'KLN-2'])
      const id = doc.issues().issues[0]!.id
      expect(doc.aliases().get(id)).toEqual(['PROJ-7'])
      expect(await new PostgresKeyLedger(db, WORKSPACE).resolve('PROJ-7')).toEqual({
        issue: id,
        key: 'KLN-1',
        alias: true,
      })
    })

    it('imports GitHub Issues with the old key owner/repo#n', async () => {
      await kilnTeam()
      const { call } = await server([])
      const res = await call('POST', '/teams/KLN/import', {
        source: 'github',
        pages: [answer('github-issues.json')],
      })
      expect((await res.json()).aliases).toEqual(['joegaudet/kiln#12', 'joegaudet/kiln#14'])
    })

    it.each([
      ['a time of creation that is no time', { created: 'soon' }],
      ['an empty title', { summary: ' ' }],
    ])('answers 400 for an issue with %s, and writes nothing', async (_, fields) => {
      await kilnTeam()
      const { call } = await server([])
      const page = answer('jira-search.json') as { issues: { fields: object }[] }
      Object.assign(page.issues[1]!.fields, fields)
      const res = await call('POST', '/teams/KLN/import', { source: 'jira', pages: [page] })
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: 'Kiln cannot read a page of jira' })
      expect((await stored('KLN')).issues().issues).toEqual([])
    })

    it('gives no priority to a Jira priority with the name of an object property', async () => {
      await kilnTeam()
      const { call } = await server([])
      const page = answer('jira-search.json') as { issues: { fields: object }[] }
      Object.assign(page.issues[0]!.fields, {
        priority: { name: 'constructor' },
        status: { statusCategory: { key: 'toString' } },
      })
      const res = await call('POST', '/teams/KLN/import', { source: 'jira', pages: [page] })
      expect(res.status).toBe(200)
      expect((await stored('KLN')).issues().issues[0]).toMatchObject({
        priority: Priority.None,
        state: 'backlog',
      })
    })

    it('imports an issue whose old key is no key of Kiln, and names the key', async () => {
      await kilnTeam()
      const { call } = await server([])
      const page = answer('jira-search.json') as { issues: { key: string }[] }
      const other = page.issues[1]!.key
      page.issues[0]!.key = 'ÄRZTE-7'
      const res = await call('POST', '/teams/KLN/import', { source: 'jira', pages: [page] })
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ aliases: [other], refused: ['ÄRZTE-7'] })
      expect((await stored('KLN')).issues().issues).toHaveLength(page.issues.length)
    })

    it('refuses a page that it cannot read, and a Linear-backed team', async () => {
      await kilnTeam()
      await link()
      const { call } = await server([])
      const bad = await call('POST', '/teams/KLN/import', { source: 'jira', pages: [{}] })
      expect(bad.status).toBe(400)
      const backed = await call('POST', '/teams/ENG/import', {
        source: 'jira',
        pages: [answer('jira-search.json')],
      })
      expect(backed.status).toBe(409)
    })
  })
})
