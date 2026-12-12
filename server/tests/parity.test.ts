// The parity rows of step 10 on the server (Kiln Tracker WI-26, FR-29): the members and their
// roles, the webhooks out, and the automation rules in the pass of a room. No test calls the
// network: the webhooks go to a fake fetch.
import { createHmac } from 'node:crypto'
import { beforeEach, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { MemoryServerBus } from '@dovetail-ts/server'
import { PostgresDocPersistence } from '@dovetail-ts/server/postgres'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { KilnDatabase } from '@kiln/db'
import { readValue } from '@kiln/github'
import {
  ActorKind,
  roleOf,
  RuleField,
  TeamDoc,
  TeamRole,
  TEAM_DOC,
  type Author,
} from '@kiln/tracker-docs'
import type { AuthzStore, Grant, StoreAuditInput } from '@benchdog-ts/authz'
import { createApp } from '../src/app.ts'
import { Role } from '../src/policy.ts'
import { createSession, type KilnUser } from '../src/sessions.ts'
import { loadDoc, Tracker } from '../src/tracker.ts'
import { deliverWebhooks, WebhookEventValue } from '../src/webhooks.ts'
import { addMembers, ENV, migratedDatabase, serverDeps, T0, testGrants } from './support.ts'

const engine = yjsEngine()
const ROOM = 'team:KLN'
const KEY = Buffer.alloc(32, 7).toString('base64')
const SOURCE = { ...ENV, KILN_OWNERS: 'joe', KILN_WEBHOOK_KEY: KEY }
const person = (id: string, at = T0): Author => ({
  actor: { kind: ActorKind.Person, id },
  at,
  origin: id,
})
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
const FULL = { min: 1, median: 2, max: 3 }

describe('the parity rows on the server (FR-29)', () => {
  let db: KilnDatabase
  let pglite: PGlite
  let docs: PostgresDocPersistence
  let tracker: Tracker
  let now: number

  beforeEach(async () => {
    ;({ db, pglite } = await migratedDatabase())
    docs = new PostgresDocPersistence(pglite)
    now = T0
    tracker = new Tracker({
      grants: testGrants(),
      db,
      docs,
      bus: new MemoryServerBus(),
      now: () => now,
      log: () => {},
    })
    const handle = engine.create()
    new TeamDoc(handle).createTeam({ name: 'Kiln' }, person('joe'))
    await docs.append(ROOM, TEAM_DOC, b64(handle.encodeUpdate()))
    await addMembers(db, [{ team: 'KLN', login: 'joe' }])
  }, 30_000)

  async function as(
    login: string,
    source: Record<string, string> = SOURCE,
    grants: AuthzStore = testGrants(),
  ) {
    const made = serverDeps(db, [], source)
    const { session } = await createSession(db, { login, node_id: `U_${login}` }, T0)
    const app = createApp({ ...made.deps, grants, tracker })
    const call = (path: string, body?: unknown) =>
      app.fetch(
        new Request(`https://kiln-server.vercel.app${path}`, {
          method: body === undefined ? 'GET' : 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${session}` },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      )
    return call
  }

  const stored = async () => new TeamDoc(await loadDoc(docs, ROOM, TEAM_DOC))

  describe('members and roles', () => {
    it('writes the role as the one grant of the member in the team, with the audit of the admin', async () => {
      const joe = await as('joe')
      await joe('/teams/KLN/members', { login: 'ana', role: 'admin' })
      expect(await testGrants().grantsFor('ana')).toEqual([
        { subject: 'ana', role: 'team-admin', effect: 'allow', tenant: 'KLN' },
      ])
      await joe('/teams/KLN/members', { login: 'ana', role: 'guest' })
      expect(await testGrants().grantsFor('ana')).toEqual([
        { subject: 'ana', role: 'team-guest', effect: 'allow', tenant: 'KLN' },
      ])
      const last = (await testGrants().auditLog()).at(-1)!
      expect([last.action, last.actor.id, last.source]).toEqual([
        'authz.grant.create',
        'joe',
        'api',
      ])
      // The admin of another team is not changed.
      await testGrants().grant({ subject: 'ana', role: 'team-admin', tenant: 'ENG' })
      expect((await joe('/teams/KLN/members/ana/remove', {})).status).toBe(204)
      expect(await testGrants().grantsFor('ana')).toEqual([
        { subject: 'ana', role: 'team-admin', effect: 'allow', tenant: 'ENG' },
      ])
    })

    it('lets an owner add a member with a role, and writes the role into the team document', async () => {
      const joe = await as('joe')
      expect((await joe('/teams/KLN/members', { login: 'ana', role: 'admin' })).status).toBe(200)
      expect((await joe('/teams/KLN/members', { login: 'gus', role: 'guest' })).status).toBe(200)
      const res = await joe('/teams/KLN/members')
      expect(await res.json()).toEqual({
        members: [
          { login: 'ana', role: 'admin' },
          { login: 'gus', role: 'guest' },
          { login: 'joe', role: 'member' },
        ],
      })
      const doc = await stored()
      expect([roleOf(doc, 'ana'), roleOf(doc, 'gus')]).toEqual([TeamRole.Admin, TeamRole.Guest])
    })

    it('lets a team admin add a member, and refuses a member, a stranger and a bad role', async () => {
      const joe = await as('joe')
      await joe('/teams/KLN/members', { login: 'ana', role: 'admin' })
      await joe('/teams/KLN/members', { login: 'bo', role: 'member' })
      expect(
        (await (await as('ana'))('/teams/KLN/members', { login: 'cy', role: 'member' })).status,
      ).toBe(200)
      expect(
        (await (await as('bo'))('/teams/KLN/members', { login: 'dee', role: 'member' })).status,
      ).toBe(403)
      expect((await (await as('zed'))('/teams/KLN/members')).status).toBe(403)
      expect((await joe('/teams/KLN/members', { login: 'eve', role: 'king' })).status).toBe(400)
    })

    /** The grant store of the test, where the write of a team role fails. */
    const failing = (method: 'grant' | 'revoke'): AuthzStore =>
      new Proxy(testGrants(), {
        get(target, key, receiver) {
          if (key === method)
            return async (grant: Grant, audit?: StoreAuditInput) => {
              if (grant.role === Role.Owner) return target[method](grant, audit)
              throw new Error(`the ${method} failed`)
            }
          const value: unknown = Reflect.get(target, key, receiver)
          return typeof value === 'function' ? value.bind(target) : value
        },
      })
    const logins = async () =>
      (await db.selectFrom('kiln_team_members').select('login').orderBy('login').execute()).map(
        row => row.login,
      )

    it('writes no row when the write of the grant fails', async () => {
      const joe = await as('joe', SOURCE, failing('grant'))
      expect((await joe('/teams/KLN/members', { login: 'gus', role: 'guest' })).status).toBe(500)
      expect(await logins()).toEqual(['joe'])
    })

    it('keeps the row when the removal of the grant fails', async () => {
      await (
        await as('joe')
      )('/teams/KLN/members', { login: 'gus', role: 'guest' })
      const joe = await as('joe', SOURCE, failing('revoke'))
      expect((await joe('/teams/KLN/members/gus/remove', {})).status).toBe(500)
      expect(await logins()).toEqual(['gus', 'joe'])
    })

    it('removes a member and the role', async () => {
      const joe = await as('joe')
      await joe('/teams/KLN/members', { login: 'gus', role: 'guest' })
      expect((await joe('/teams/KLN/members/gus/remove', {})).status).toBe(204)
      const rows = await db.selectFrom('kiln_team_members').select('login').execute()
      expect(rows.map(row => row.login)).toEqual(['joe'])
      expect(roleOf(await stored(), 'gus')).toBe(TeamRole.Member)
    })

    it('refuses the update of a guest in the room', async () => {
      await (
        await as('joe')
      )('/teams/KLN/members', { login: 'gus', role: 'guest' })
      const copy = (await stored()).doc
      const before = copy.encodeStateVector()
      copy.map('issues').set(`${crypto.randomUUID()}/title`, 'A')
      const gus: KilnUser = { id: 'gus', nodeId: 'U_gus' }
      const ok = await tracker.validateUpdate(copy.encodeUpdate(before), {
        user: gus,
        room: ROOM,
        doc: TEAM_DOC,
      } as never)
      expect(ok).toBe(false)
    })
    it('refuses an issue text from a guest', async () => {
      await (
        await as('joe')
      )('/teams/KLN/members', { login: 'gus', role: 'guest' })
      await (
        await as('joe')
      )('/teams/KLN/members', { login: 'bo', role: 'member' })
      const text = engine.create()
      const before = text.encodeStateVector()
      text.map('description').set('x', 'y')
      const update = text.encodeUpdate(before)
      const context = (id: string) =>
        ({
          user: { id, nodeId: `U_${id}` },
          room: ROOM,
          doc: `issue:${crypto.randomUUID()}`,
        }) as never
      expect(await tracker.validateUpdate(update, context('gus'))).toBe(false)
      expect(await tracker.validateUpdate(update, context('bo'))).toBe(true)
    })
  })

  describe('webhooks out', () => {
    it('gives an admin a webhook with a secret, and refuses http and a server with no key', async () => {
      const joe = await as('joe')
      const res = await joe('/teams/KLN/webhooks', { url: 'https://hooks.example.com/kiln' })
      expect(res.status).toBe(200)
      const made = (await res.json()) as { id: string; url: string; secret: string }
      expect(made.secret).toMatch(/^whsec_[\w-]{32}$/)
      const row = await db.selectFrom('kiln_webhooks').selectAll().executeTakeFirstOrThrow()
      expect(row.secret).not.toContain(made.secret)
      const list = await (await joe('/teams/KLN/webhooks')).json()
      expect(list).toEqual({ webhooks: [{ id: made.id, url: 'https://hooks.example.com/kiln' }] })
      expect((await joe('/teams/KLN/webhooks', { url: 'http://hooks.example.com' })).status).toBe(
        400,
      )
      // A webhook cannot point at the server itself or at a private network.
      for (const url of [
        'https://localhost/x',
        'https://127.0.0.1/x',
        'https://10.0.0.5/x',
        'https://172.16.1.1/x',
        'https://192.168.1.1/x',
        'https://169.254.169.254/latest',
        'https://[::1]/x',
        'https://[fd00::1]/x',
        'https://db.internal/x',
        'https://postgres/x',
      ])
        expect((await joe('/teams/KLN/webhooks', { url })).status, url).toBe(400)
      const noKey = await as('joe', { ...ENV, KILN_OWNERS: 'joe' })
      expect((await noKey('/teams/KLN/webhooks', { url: 'https://a.example.com' })).status).toBe(
        503,
      )
      expect((await joe(`/teams/KLN/webhooks/${made.id}/remove`, {})).status).toBe(204)
      expect(await db.selectFrom('kiln_webhooks').selectAll().execute()).toEqual([])
    })

    it('sends each change of state, signed with the secret, and not again when it got a 2xx', async () => {
      const joe = await as('joe')
      const made = (await (
        await joe('/teams/KLN/webhooks', { url: 'https://hooks.example.com/kiln' })
      ).json()) as { secret: string }
      now = T0 + 1000
      const id = await tracker.change('KLN', doc => {
        const id = doc.createIssue({ title: 'A', estimate: FULL }, person('joe', now))
        doc.move(id, 'todo', person('joe', now))
        return id
      })
      const sent: { url: string; headers: Headers; body: string }[] = []
      const fetch = (async (url: string, init: RequestInit) => {
        sent.push({ url, headers: new Headers(init.headers), body: String(init.body) })
        return new Response(null, { status: 204 })
      }) as typeof globalThis.fetch
      const deliver = deliverWebhooks({ db, fetch, key: KEY, log: () => {} })
      expect(await deliver('KLN')).toBe(1)
      expect(sent.map(s => s.url)).toEqual(['https://hooks.example.com/kiln'])
      const signature = createHmac('sha256', made.secret).update(sent[0]!.body).digest('hex')
      expect(sent[0]!.headers.get('x-kiln-signature')).toBe(`sha256=${signature}`)
      expect(sent[0]!.headers.get('x-kiln-event')).toBe('issue.state')
      const event = readValue(WebhookEventValue, JSON.parse(sent[0]!.body)).value
      expect([event.team, event.issue, event.from, event.to, event.actor.id]).toEqual([
        'KLN',
        id,
        'triage',
        'todo',
        'joe',
      ])
      expect(await deliver('KLN')).toBe(0)
    })

    it('lets a write end before the deliveries after its pass end', async () => {
      let release = () => {}
      const teams: string[] = []
      const slow = new Tracker({
        grants: testGrants(),
        db,
        docs,
        bus: new MemoryServerBus(),
        now: () => now,
        log: () => {},
        afterPass: team => {
          teams.push(team)
          return new Promise<void>(done => (release = done))
        },
      })
      await slow.change('KLN', doc => void doc.createIssue({ title: 'A' }, person('joe')))
      expect(teams).toEqual(['KLN'])
      release()
      await slow.afterIdle()
    })

    it('sends a failed delivery again at the next pass', async () => {
      await (
        await as('joe')
      )('/teams/KLN/webhooks', { url: 'https://hooks.example.com/kiln' })
      now = T0 + 1000
      await tracker.change('KLN', doc => {
        const id = doc.createIssue({ title: 'A', estimate: FULL }, person('joe', now))
        doc.move(id, 'todo', person('joe', now))
      })
      let status = 500
      const fetch = (async () => new Response(null, { status })) as typeof globalThis.fetch
      const deliver = deliverWebhooks({ db, fetch, key: KEY, log: () => {} })
      expect(await deliver('KLN')).toBe(0)
      status = 200
      expect(await deliver('KLN')).toBe(1)
    })
  })

  describe('automation rules', () => {
    it('runs a rule in the pass of the room, as the server', async () => {
      await tracker.change('KLN', doc => {
        doc.setRole('joe', TeamRole.Admin)
        doc.saveRule(
          { name: 'Review to ana', state: 'review', field: RuleField.Assignee, value: 'ana' },
          person('joe'),
        )
      })
      now = T0 + 1000
      const id = await tracker.change('KLN', doc => {
        const id = doc.createIssue({ title: 'A', estimate: FULL }, person('joe', now))
        doc.move(id, 'review', person('joe', now))
        return id
      })
      expect((await stored()).issue(id)?.assignee).toBe('ana')
    })
  })
})
