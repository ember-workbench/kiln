// POST /hooks/benchdog: the audit sink of Benchdog moves issues and files OPS issues (Kiln
// Tracker FR-19, FR-20, WI-18). The entries have the shape of spec/schema/audit-entry.schema.json
// of joegaudet/benchdog (PR #136, Tracker WI-17), and the sink signs the body as `webhookSink`
// of @benchdog-ts/core does: `x-benchdog-signature: sha256=<HMAC-SHA256 of the body, in hex>`.
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { webhookSink, type AuditEntry } from '@benchdog-ts/core'
import { MemoryServerBus } from '@dovetail-ts/server'
import { PostgresDocPersistence } from '@dovetail-ts/server/postgres'
import type { KilnDatabase } from '@kiln/db'
import { ActorKind, OpsKind, Priority, TeamDoc, TEAM_DOC, type Author } from '@kiln/tracker-docs'
import { createApp } from '../src/app.ts'
import { createSession } from '../src/sessions.ts'
import { loadDoc, Tracker } from '../src/tracker.ts'
import { addOwners, ENV, migratedDatabase, serverDeps, T0, testGrants } from './support.ts'

const SECRET = 'It is the secret of the webhook channel of Benchdog'
const ROOM = 'team:KLN'
const FLAG = 'tracker.story-stick'
const ana: Author = { actor: { kind: ActorKind.Person, id: 'ana' }, at: T0 - 9e6, origin: 'ana' }
const github: Author = { actor: { kind: ActorKind.GitHub, id: 'joegaudet/kiln#40' }, at: T0 - 1e6 }
const ESTIMATE = { min: 3, median: 5, max: 8 }
const ID = [1, 2, 3].map(n => `00000000-0000-4000-8000-00000000000${n}`)

type Entry = Record<string, unknown>
const ENTRIES = JSON.parse(
  readFileSync(new URL('./answers/benchdog/hook-entries.json', import.meta.url), 'utf8'),
) as Record<'step' | 'halted' | 'completed', Entry>

const sign = (body: string, secret = SECRET) =>
  `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`

function hook(entry: unknown, signature?: string | null) {
  const text = JSON.stringify(entry)
  const header = signature === undefined ? sign(text) : signature
  return new Request('https://kiln-server.vercel.app/hooks/benchdog', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(header ? { 'x-benchdog-signature': header } : {}),
    },
    body: text,
  })
}

describe('POST /hooks/benchdog', () => {
  let db: KilnDatabase
  let docs: PostgresDocPersistence
  let tracker: Tracker

  beforeEach(async () => {
    const database = await migratedDatabase()
    db = database.db
    docs = new PostgresDocPersistence(database.pglite)
    tracker = new Tracker({
      grants: testGrants(),
      db,
      docs,
      bus: new MemoryServerBus(),
      now: () => T0,
      log: () => {},
    })
    // The team KLN: KLN-1 and KLN-2 merged behind the flag, KLN-3 in review behind it.
    const handle = await loadDoc(docs, ROOM, TEAM_DOC)
    const doc = new TeamDoc(handle)
    doc.createTeam({ name: 'Kiln' }, ana)
    for (const id of ID) {
      doc.createIssue(
        { id, title: `Issue ${id.at(-1)}`, state: 'started', estimate: ESTIMATE },
        ana,
      )
      doc.set(id, 'flag', FLAG, ana)
    }
    doc.move(ID[0]!, 'done', github)
    doc.move(ID[1]!, 'done', github)
    doc.move(ID[2]!, 'review', github)
    await tracker.docs.append(ROOM, TEAM_DOC, Buffer.from(handle.encodeUpdate()).toString('base64'))
    handle.destroy()
    await tracker.idle()
  }, 30_000)

  function app(secret: string | null = SECRET) {
    const source = {
      ...ENV,
      ...(secret ? { KILN_BENCHDOG_WEBHOOK_SECRET: secret } : {}),
    }
    const { deps, logs } = serverDeps(db, [], source)
    return { app: createApp({ ...deps, tracker }), logs }
  }

  const team = async (room: string) => new TeamDoc(await loadDoc(docs, room, TEAM_DOC))

  it('moves the merged issues of the flag to In release at the first rollout step', async () => {
    const res = await app().app.fetch(hook(ENTRIES.step))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ moved: ['KLN-1', 'KLN-2'], filed: null })
    const doc = await team(ROOM)
    expect(ID.map(id => doc.issue(id)!.state)).toEqual(['in-release', 'in-release', 'review'])
    const last = doc.history(ID[0]).at(-1)!
    expect([last.to, last.at, last.actor.kind]).toEqual([
      'in-release',
      Date.parse('2026-12-06T22:00:00Z'),
      ActorKind.Benchdog,
    ])
  })

  it('moves the issues to Live at rollout.completed, at the time of the entry', async () => {
    const { app: server } = app()
    await server.fetch(hook(ENTRIES.step))
    const res = await server.fetch(hook(ENTRIES.completed))
    expect(await res.json()).toEqual({ moved: ['KLN-1', 'KLN-2'], filed: null })
    const doc = await team(ROOM)
    expect(doc.issue(ID[0]!)!.state).toBe('live')
    expect(doc.history(ID[0]).at(-1)!.at).toBe(Date.parse('2026-12-10T09:00:00Z'))
  })

  it('writes no second move when Benchdog sends the same entry again', async () => {
    const { app: server } = app()
    await server.fetch(hook(ENTRIES.step))
    const res = await server.fetch(hook(ENTRIES.step))
    expect(await res.json()).toEqual({ moved: [], filed: null })
    expect((await team(ROOM)).history(ID[0]).filter(e => e.to === 'in-release')).toHaveLength(1)
  })

  it('files one issue in OPS for a halted rollout, and moves no issue', async () => {
    const res = await app().app.fetch(hook(ENTRIES.halted))
    expect(await res.json()).toEqual({ moved: [], filed: 'OPS-1' })
    const ops = await team('team:OPS')
    const [issue] = ops.issues().issues
    expect([issue!.key, issue!.state, issue!.priority, issue!.flag, issue!.labels]).toEqual([
      'OPS-1',
      'triage',
      Priority.Urgent,
      FLAG,
      [OpsKind.Halted.value],
    ])
    expect(issue!.title).toBe(
      'The rollout of tracker.story-stick halted: The guard "client-errors" saw client.errors 0.026 for "on", against 0.01 for "off"',
    )
    expect((await team(ROOM)).issue(ID[0]!)!.state).toBe('done')
  })

  it('files one issue for a halt that Benchdog sends two times, and for a second breach', async () => {
    const { app: server } = app()
    await server.fetch(hook(ENTRIES.halted))
    await server.fetch(hook(ENTRIES.halted))
    const again = { ...ENTRIES.halted, seq: 9, at: '2026-12-07T11:00:00Z' }
    const res = await server.fetch(hook(again))
    expect(await res.json()).toEqual({ moved: [], filed: null })
    expect((await team('team:OPS')).issues().issues).toHaveLength(1)
  })

  it('lets the owners see the team OPS by their GitHub role, so they can open the issue', async () => {
    await addOwners('octocat')
    await app().app.fetch(hook(ENTRIES.halted))
    // The server writes no room member: the GitHub org gives the role of each owner.
    expect(await db.selectFrom('kiln_team_members').selectAll().execute()).toEqual([])
    const { session } = await createSession(db, { login: 'octocat', node_id: 'U_1' }, T0)
    const teams = await app().app.fetch(
      new Request('https://kiln-server.vercel.app/teams', {
        headers: { authorization: `Bearer ${session}` },
      }),
    )
    expect(await teams.json()).toEqual({ teams: ['KLN', 'OPS'] })
  })

  it('takes an entry that the webhook sink of Benchdog signs and posts', async () => {
    const server = app().app
    const answers: number[] = []
    const sink = webhookSink({
      url: 'https://kiln-server.vercel.app/hooks/benchdog',
      secret: SECRET,
      fetch: async (url, init) => {
        const res = await server.fetch(new Request(url, init))
        answers.push(res.status)
        return res
      },
    })
    await sink.send(ENTRIES.halted as unknown as AuditEntry)
    expect(answers).toEqual([200])
    expect((await team('team:OPS')).issues().issues).toHaveLength(1)
  })

  it('answers 401 and files nothing for an entry with a wrong signature or none', async () => {
    const server = app().app
    for (const signature of [sign('{}'), sign(JSON.stringify(ENTRIES.halted), 'other'), null]) {
      const res = await server.fetch(hook(ENTRIES.halted, signature))
      expect(res.status).toBe(401)
    }
    expect((await team('team:OPS')).issues().issues).toEqual([])
  })

  it('refuses each entry when the server has no webhook secret', async () => {
    const res = await app(null).app.fetch(
      hook(ENTRIES.halted, sign(JSON.stringify(ENTRIES.halted))),
    )
    expect(res.status).toBe(401)
  })

  it('does nothing for an entry of another environment, or for a kill by an owner', async () => {
    const { app: server } = app()
    const beta = { ...ENTRIES.step, environment: 'beta' }
    const kill = { ...ENTRIES.halted, action: 'flag.kill' }
    for (const entry of [beta, kill]) {
      const res = await server.fetch(hook(entry))
      expect(await res.json()).toEqual({ moved: [], filed: null })
    }
    expect((await team(ROOM)).issue(ID[0]!)!.state).toBe('done')
    expect((await team('team:OPS')).issues().issues).toEqual([])
  })

  it('answers 400 for a body that is not an audit entry', async () => {
    const res = await app().app.fetch(hook({ action: 'rollout.step' }))
    expect(res.status).toBe(400)
  })

  it('logs the entry and its result, with no reason', async () => {
    const { app: server, logs } = app()
    await server.fetch(hook(ENTRIES.halted))
    expect(logs).toContain(
      'benchdog hook 8 rollout.halted tracker.story-stick: moved none, filed OPS-1',
    )
    expect(logs.join('\n')).not.toContain('client-errors')
  })
})
