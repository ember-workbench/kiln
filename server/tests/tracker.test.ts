// The tracker rooms (Kiln Tracker WI-12): the checks of each update, the keys of the ledger at the
// first sync (FR-37), and the projection of each team document into Postgres.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import {
  MemoryServerBus,
  type BusMessage,
  type DocPersistence,
  type DovetailServer,
} from '@dovetail-ts/server'
import { PostgresDocPersistence } from '@dovetail-ts/server/postgres'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { DocHandle } from '@dovetail-ts/crdt'
import type { ClientMessage, ServerMessage, ServerTransport } from '@dovetail-ts/protocol'
import { PostgresKeyLedger, type KilnDatabase } from '@kiln/db'
import { ActorKind, RelationKind, TeamDoc, TEAM_DOC, type Author } from '@kiln/tracker-docs'
import { createRooms } from '../src/rooms.ts'
import { createSession, type KilnUser } from '../src/sessions.ts'
import { Tracker, WORKSPACE } from '../src/tracker.ts'
import { Role, teamGrant } from '../src/policy.ts'
import { addMembers, migratedDatabase, T0, testGrants } from './support.ts'

const engine = yjsEngine()
const ROOM = 'team:KLN'
const ana: Author = { actor: { kind: ActorKind.Person, id: 'ana' }, at: T0, origin: 'ana' }
const bo: Author = { actor: { kind: ActorKind.Person, id: 'bo' }, at: T0 + 1000, origin: 'bo' }
const ANA: KilnUser = { id: 'ana', nodeId: 'U_ana' }
const BO: KilnUser = { id: 'bo', nodeId: 'U_bo' }
const ID_A = '00000000-0000-4000-8000-00000000000a'
const ID_B = '00000000-0000-4000-8000-00000000000b'

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')

/** The update that `change` makes on a copy of `base`, as a client sends it. */
function updateOf(base: DocHandle, change: (doc: TeamDoc) => void): Uint8Array {
  const copy = engine.load(base.snapshot())
  const before = copy.encodeStateVector()
  change(new TeamDoc(copy))
  return copy.encodeUpdate(before)
}

describe('the tracker of the rooms', () => {
  let db: KilnDatabase
  let pglite: PGlite
  let docs: PostgresDocPersistence
  let bus: MemoryServerBus
  let published: BusMessage[]
  let logs: string[]
  let tracker: Tracker

  beforeEach(async () => {
    ;({ db, pglite } = await migratedDatabase())
    docs = new PostgresDocPersistence(pglite)
    bus = new MemoryServerBus()
    published = []
    bus.subscribe(message => void published.push(message))
    logs = []
    tracker = new Tracker({
      grants: testGrants(),
      db,
      docs,
      bus,
      now: () => T0,
      log: line => void logs.push(line),
    })
  }, 30_000)

  /** The team document as the server stores it. */
  async function stored(): Promise<TeamDoc> {
    const handle = engine.create()
    for (const update of await docs.load(ROOM, TEAM_DOC))
      handle.applyUpdate(Buffer.from(update, 'base64'))
    return new TeamDoc(handle)
  }

  /** A client update that passes the check, then goes to the store of the server. */
  async function send(user: KilnUser, change: (doc: TeamDoc) => void) {
    const update = updateOf((await stored()).doc, change)
    const context = { user, session: `s_${user.id}`, room: ROOM, doc: TEAM_DOC }
    expect(await tracker.validateUpdate(update, context)).toBe(true)
    await tracker.docs.append(ROOM, TEAM_DOC, b64(update))
    await tracker.idle()
  }

  // Postgres takes 65,535 parameters in one statement, and a change of state has 9.
  it('projects a team with more changes of state than one insert can take', async () => {
    const changes = 7300
    await tracker.change('KLN', doc => {
      doc.createIssue({ id: ID_A, title: 'A' }, ana)
      const events = doc.doc.map('events')
      for (let n = 0; n < changes; n++)
        events.set(`${ID_A}/${ID_B.slice(0, -4)}${n.toString(16).padStart(4, '0')}`, {
          from: 'triage',
          to: 'triage',
          at: T0,
          actor: { kind: 'person', id: 'ana' },
        })
    })
    expect(logs).toEqual([])
    const { n } = await db
      .selectFrom('tracker_state_changes')
      .select(eb => eb.fn.countAll<string>().as('n'))
      .executeTakeFirstOrThrow()
    expect(Number(n)).toBe(changes)
  }, 60_000)

  describe('validateUpdate', () => {
    it('lets a good update of a member in', async () => {
      const update = updateOf(engine.create(), doc => doc.createTeam({ name: 'Kiln' }, ana))
      const context = { user: ANA, session: 's_1', room: ROOM, doc: TEAM_DOC }
      expect(await tracker.validateUpdate(update, context)).toBe(true)
    })

    it('refuses a client update that changes a key, and logs the problem with no content', async () => {
      await send(ANA, doc => doc.createIssue({ id: ID_A, title: 'Secret title' }, ana))
      const update = updateOf((await stored()).doc, doc =>
        doc.doc.map('issues').set(`${ID_A}/key`, 'KLN-9'),
      )
      const context = { user: ANA, session: 's_1', room: ROOM, doc: TEAM_DOC }
      expect(await tracker.validateUpdate(update, context)).toBe(false)
      expect(logs).toEqual([`refused update team:KLN/issues: issues/${ID_A}/key server-only`])
      expect(logs.join()).not.toContain('Secret')
    })

    it('logs no text that a client chose as a key', async () => {
      const update = updateOf(engine.create(), doc =>
        doc.doc.map('issues').set(`${ID_A}/the secret title of a plan`, 'x'),
      )
      const context = { user: ANA, session: 's_1', room: ROOM, doc: TEAM_DOC }
      expect(await tracker.validateUpdate(update, context)).toBe(false)
      expect(logs).toEqual([`refused update team:KLN/issues: issues/${ID_A}/* bad-value`])
    })

    it('refuses a change of the history of states (FR-11)', async () => {
      await send(ANA, doc => {
        const id = doc.createIssue({ id: ID_A, title: 'A' }, ana)
        doc.move(id, 'triage', ana)
      })
      const [key] = (await stored()).doc.map('events').entries()[0]!
      const update = updateOf((await stored()).doc, doc =>
        doc.doc
          .map('events')
          .set(key, { from: null, to: 'done', at: 0, actor: { kind: 'person', id: 'ana' } }),
      )
      expect(
        await tracker.validateUpdate(update, {
          user: ANA,
          session: 's',
          room: ROOM,
          doc: TEAM_DOC,
        }),
      ).toBe(false)
    })

    it('lets the text of an issue in, and refuses other documents and rooms', async () => {
      const text = engine.create()
      text.map('dovetail:threads').set('t1', 'a comment')
      const update = text.encodeUpdate()
      const at = (room: string, doc: string, user: KilnUser | null = ANA) =>
        tracker.validateUpdate(update, { user, session: 's', room, doc })
      await testGrants().grant(teamGrant('KLN', 'ana', 'member'))
      expect(await at(ROOM, `issue:${ID_A}`)).toBe(true)
      expect(await at(ROOM, 'issue:KLN-1')).toBe(false)
      expect(await at(ROOM, 'notes')).toBe(false)
      expect(await at('notifications', TEAM_DOC)).toBe(false)
      expect(await at(ROOM, `issue:${ID_A}`, null)).toBe(false)
    })
  })

  describe('the writers of an issue text (FR-29)', () => {
    const text = engine.create()
    text.map('dovetail:threads').set('t1', 'a comment')
    const update = text.encodeUpdate()
    const write = (login: string) =>
      tracker.validateUpdate(update, {
        user: { id: login, nodeId: `U_${login}` },
        session: 's',
        room: ROOM,
        doc: `issue:${ID_A}`,
      })

    it('lets an owner, an admin and a member of the team write', async () => {
      await testGrants().grant({ subject: 'own', role: Role.Owner })
      await testGrants().grant(teamGrant('KLN', 'adm', 'admin'))
      await testGrants().grant(teamGrant('KLN', 'mem', 'member'))
      expect([await write('own'), await write('adm'), await write('mem')]).toEqual([
        true,
        true,
        true,
      ])
    })

    it('refuses a guest, a revoked guest, a login with no grant and a member of another team', async () => {
      await testGrants().grant(teamGrant('KLN', 'gus', 'guest'))
      await testGrants().grant(teamGrant('KLN', 'rev', 'guest'))
      await testGrants().revoke(teamGrant('KLN', 'rev', 'guest'))
      await testGrants().grant(teamGrant('OPS', 'ops', 'member'))
      expect([
        await write('gus'),
        await write('rev'),
        await write('nobody'),
        await write('ops'),
      ]).toEqual([false, false, false, false])
    })

    it('refuses an agent, also when its ID has a role of the team (FR-28)', async () => {
      await testGrants().grant(teamGrant('KLN', 'agent:claude', 'member'))
      const user: KilnUser = { id: 'agent:claude', nodeId: '', agentTeam: 'KLN' }
      const context = { user, session: 's', room: ROOM, doc: `issue:${ID_A}` }
      expect(await tracker.validateUpdate(update, context)).toBe(false)
    })

    it('refuses a member with a deny grant on the team role', async () => {
      await testGrants().grant(teamGrant('KLN', 'den', 'member'))
      await testGrants().grant({ ...teamGrant('KLN', 'den', 'member'), effect: 'deny' })
      expect(await write('den')).toBe(false)
    })
  })

  describe('the keys at the first sync (FR-37)', () => {
    it('gives the team its key and each new issue the next number, in order of creation', async () => {
      // Two clients make an issue with no network. Bo made his first, then the two sync.
      const base = engine.create()
      const fromAna = updateOf(base, doc => {
        doc.createTeam({ name: 'Kiln' }, ana)
        doc.createIssue({ id: ID_A, title: 'A' }, { ...ana, at: T0 + 5000 })
      })
      const fromBo = updateOf(base, doc => doc.createIssue({ id: ID_B, title: 'B' }, bo))
      await tracker.docs.append(ROOM, TEAM_DOC, b64(fromAna))
      await tracker.docs.append(ROOM, TEAM_DOC, b64(fromBo))
      await tracker.idle()

      const doc = await stored()
      expect(doc.team().key).toBe('KLN')
      expect(doc.issue(ID_B)!.key).toBe('KLN-1')
      expect(doc.issue(ID_A)!.key).toBe('KLN-2')
      expect(await new PostgresKeyLedger(db, WORKSPACE).keyOf(ID_A)).toBe('KLN-2')
    })

    it('relays the keys to the room with the origin of the server', async () => {
      await send(ANA, doc => doc.createIssue({ id: ID_A, title: 'A' }, ana))
      const relayed = published.filter(m => m.type === 'doc-update')
      expect(relayed).toHaveLength(1)
      expect(relayed[0]).toMatchObject({ room: ROOM, doc: TEAM_DOC, origin: 'server' })
      const peer = engine.create()
      peer.applyUpdate(Buffer.from((relayed[0] as { update: string }).update, 'base64'))
      expect(peer.map('issues').get(`${ID_A}/key`)).toBe('KLN-1')
    })

    it('writes nothing when each issue has its key', async () => {
      await send(ANA, doc => doc.createIssue({ id: ID_A, title: 'A' }, ana))
      published.length = 0
      await send(ANA, doc => doc.set(ID_A, 'title', 'B', ana))
      expect(published).toEqual([])
      expect((await stored()).issue(ID_A)).toMatchObject({ key: 'KLN-1', title: 'B' })
    })

    it('gives the new key after a change of the team key, and keeps the old key as an alias', async () => {
      await send(ANA, doc => doc.createIssue({ id: ID_A, title: 'A' }, ana))
      const ledger = new PostgresKeyLedger(db, WORKSPACE)
      expect(await ledger.renameTeam('KLN', 'KIL')).toEqual({ ok: true, value: 'KIL' })
      await send(BO, doc => doc.createIssue({ id: ID_B, title: 'B' }, bo))
      const doc = await stored()
      expect(doc.team().key).toBe('KIL')
      expect(doc.issue(ID_A)!.key).toBe('KIL-1')
      expect(doc.issue(ID_B)!.key).toBe('KIL-2')
      expect(doc.doc.map('aliases').get('KLN-1')).toBe(ID_A)
      expect(await ledger.resolve('KLN-1')).toEqual({ issue: ID_A, key: 'KIL-1', alias: true })
    })
  })

  describe('the projection', () => {
    it('writes each team, issue, relation and change of state into Postgres', async () => {
      await send(ANA, doc => {
        doc.createTeam({ name: 'Kiln' }, ana)
        doc.createIssue({ id: ID_A, title: 'A', estimate: { min: 1, median: 2, max: 5 } }, ana)
        doc.createIssue({ id: ID_B, title: 'B' }, ana)
        doc.relate(ID_A, RelationKind.Blocks, ID_B, ana)
        doc.move(ID_A, 'todo', ana)
      })
      const teams = await db.selectFrom('tracker_teams').selectAll().execute()
      expect(teams).toMatchObject([{ workspace: WORKSPACE, team: 'KLN', key: 'KLN', name: 'Kiln' }])
      const issues = await db
        .selectFrom('tracker_issues')
        .select([
          'issue',
          'key',
          'title',
          'state',
          'estimate_min',
          'estimate_median',
          'estimate_max',
        ])
        .orderBy('key')
        .execute()
      expect(issues).toEqual([
        {
          issue: ID_A,
          key: 'KLN-1',
          title: 'A',
          state: 'todo',
          estimate_min: 1,
          estimate_median: 2,
          estimate_max: 5,
        },
        {
          issue: ID_B,
          key: 'KLN-2',
          title: 'B',
          state: 'triage',
          estimate_min: null,
          estimate_median: null,
          estimate_max: null,
        },
      ])
      const relations = await db.selectFrom('tracker_relations').selectAll().execute()
      expect(relations).toMatchObject([
        { from_issue: ID_A, kind: 'blocks', to_issue: ID_B, by: 'ana' },
      ])
      const changes = await db.selectFrom('tracker_state_changes').selectAll().execute()
      expect(
        changes.map(c => [c.issue, c.from_state, c.to_state, c.actor_kind, c.actor_id]),
      ).toEqual([[ID_A, 'triage', 'todo', 'person', 'ana']])
    })

    it('follows the document: a removed relation leaves the projection', async () => {
      await send(ANA, doc => {
        doc.createIssue({ id: ID_A, title: 'A' }, ana)
        doc.createIssue({ id: ID_B, title: 'B' }, ana)
        doc.relate(ID_A, RelationKind.Related, ID_B, ana)
      })
      await send(ANA, doc => doc.unrelate(ID_A, RelationKind.Related, ID_B, ana))
      expect(await db.selectFrom('tracker_relations').selectAll().execute()).toEqual([])
    })

    it('logs a failed pass and does not refuse the stored update', async () => {
      // Cascade: the search view of WI-21 reads the table.
      await pglite.exec('drop table tracker_issues cascade')
      const update = updateOf(engine.create(), doc =>
        doc.createIssue({ id: ID_A, title: 'A' }, ana),
      )
      await tracker.docs.append(ROOM, TEAM_DOC, b64(update))
      await tracker.idle()
      expect(await docs.load(ROOM, TEAM_DOC)).toContain(b64(update))
      expect(logs.some(line => line.startsWith('tracker pass team:KLN failed:'))).toBe(true)
    })

    it('runs one more pass for an update that the store ends as a pass ends', async () => {
      // The first pass waits for `armed`, then fails. Its log lets the second append end, in the
      // same turn as the end of the pass. The second update must get a pass of its own.
      let arm!: () => void
      const armed = new Promise<void>(resolve => (arm = resolve))
      let release!: () => void
      const released = new Promise<void>(resolve => (release = resolve))
      let first = true
      const inner: DocPersistence = {
        load: async (room, doc) => {
          if (!first) return docs.load(room, doc)
          first = false
          await armed
          throw new Error('the store is down')
        },
        append: (room, doc, update) =>
          update === b64(second) ? released : docs.append(room, doc, update),
      }
      const gated = new Tracker({
        grants: testGrants(),
        db,
        docs: inner,
        bus,
        now: () => T0,
        log: () => release(),
      })
      const one = updateOf(engine.create(), doc => doc.createIssue({ id: ID_A, title: 'A' }, ana))
      const base = engine.create()
      base.applyUpdate(one)
      const second = updateOf(base, doc => doc.createIssue({ id: ID_B, title: 'B' }, ana))
      await gated.docs.append(ROOM, TEAM_DOC, b64(one))
      await docs.append(ROOM, TEAM_DOC, b64(second))
      const ends = gated.docs.append(ROOM, TEAM_DOC, b64(second))
      arm()
      await ends
      await gated.idle()
      const doc = await stored()
      expect([doc.issue(ID_A)?.key, doc.issue(ID_B)?.key]).toEqual(['KLN-1', 'KLN-2'])
    })
  })
})

/** A client connection on the server, with the messages that it gets. */
function connect(server: DovetailServer<KilnUser>) {
  const listeners: ((message: ClientMessage) => void)[] = []
  const got: ServerMessage[] = []
  const transport: ServerTransport = {
    isOpen: true,
    open: async () => {},
    send: message => void got.push(message),
    close: () => {},
    onMessage: listener => {
      listeners.push(listener)
      return () => {}
    },
    onClose: () => () => {},
  }
  server.accept(transport)
  return { got, send: (message: ClientMessage) => listeners.forEach(l => l(message)) }
}

describe('the Dovetail rooms with the tracker', () => {
  it('relays the key of a new issue to each member, and no refused update', async () => {
    const { db, pglite } = await migratedDatabase()
    await addMembers(db, [
      { team: 'KLN', login: 'ana' },
      { team: 'KLN', login: 'bo' },
    ])
    const session = async (login: string) =>
      (await createSession(db, { login, node_id: `U_${login}` }, T0)).session
    const { server, tracker } = await createRooms({
      grants: testGrants(),
      db,
      stores: pglite,
      listener: pglite,
      now: () => T0,
      log: () => {},
    })
    try {
      const a = connect(server)
      const b = connect(server)
      a.send({ type: 'hello', versions: [1], token: await session('ana') })
      b.send({ type: 'hello', versions: [1], token: await session('bo') })
      await vi.waitFor(() => expect(b.got.some(m => m.type === 'welcome')).toBe(true))
      a.send({ type: 'join', id: 'j1', room: ROOM })
      b.send({ type: 'join', id: 'j2', room: ROOM })
      await vi.waitFor(() => expect(b.got.some(m => m.type === 'ack')).toBe(true))

      const update = updateOf(engine.create(), doc =>
        doc.createIssue({ id: ID_A, title: 'A' }, ana),
      )
      a.send({ type: 'doc-update', room: ROOM, doc: TEAM_DOC, update: b64(update) })
      await vi.waitFor(() =>
        expect(
          b.got.filter(m => m.type === 'doc-update').map(m => (m as { origin?: string }).origin),
        ).toContain('server'),
      )
      await tracker.idle()
      const peer = engine.create()
      for (const m of b.got)
        if (m.type === 'doc-update') peer.applyUpdate(Buffer.from(m.update, 'base64'))
      expect(new TeamDoc(peer).issue(ID_A)!.key).toBe('KLN-1')

      // A client that was offline sends its changes in the sync of its join: step 2.
      const offline = updateOf(peer, doc => doc.createIssue({ id: ID_B, title: 'B' }, ana))
      a.send({ type: 'doc-sync', room: ROOM, doc: TEAM_DOC, step: 2, update: b64(offline) })
      await vi.waitFor(async () => {
        await tracker.idle()
        for (const m of b.got)
          if (m.type === 'doc-update') peer.applyUpdate(Buffer.from(m.update, 'base64'))
        expect(new TeamDoc(peer).issue(ID_B)?.key).toBe('KLN-2')
      })

      const before = b.got.length
      const bad = updateOf(peer, doc => doc.doc.map('issues').set(`${ID_A}/key`, 'KLN-7'))
      a.send({ type: 'doc-update', room: ROOM, doc: TEAM_DOC, update: b64(bad) })
      await vi.waitFor(() =>
        expect(a.got.some(m => m.type === 'error' && m.code === 'invalid-message')).toBe(true),
      )
      expect(b.got.slice(before).filter(m => m.type === 'doc-update')).toEqual([])
    } finally {
      server.close()
    }
  }, 30_000)
})
