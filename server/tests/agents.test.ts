// Agents take ready work (Kiln Tracker FR-28, WI-25): the agent tokens of the owners, the MCP
// tools of POST /mcp, and an agent in the room of its team. The MCP client of the tests is the
// client of @modelcontextprotocol/sdk, as Foreman uses it. No test calls the network.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { MemoryServerBus, type DovetailServer } from '@dovetail-ts/server'
import { PostgresDocPersistence } from '@dovetail-ts/server/postgres'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { DocHandle } from '@dovetail-ts/crdt'
import type { ClientMessage, ServerMessage, ServerTransport } from '@dovetail-ts/protocol'
import type { KilnDatabase } from '@kiln/db'
import {
  ActorKind,
  issueTextDoc,
  RelationKind,
  TeamDoc,
  TEAM_DOC,
  type Author,
} from '@kiln/tracker-docs'
import { createApp } from '../src/app.ts'
import { AGENT_COMMENTS, AGENT_THREADS } from '../src/agents.ts'
import { createRooms, roomHooks } from '../src/rooms.ts'
import { createSession, type KilnUser } from '../src/sessions.ts'
import { loadDoc, Tracker } from '../src/tracker.ts'
import {
  addMembers,
  addOwners,
  ENV,
  migratedDatabase,
  serverDeps,
  T0,
  testGrants,
} from './support.ts'

const engine = yjsEngine()
const ROOM = 'team:KLN'
const SOURCE = ENV
const joe: Author = { actor: { kind: ActorKind.Person, id: 'joe' }, at: T0, origin: 'joe' }
const FULL = { min: 1, median: 2, max: 3 }
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')

describe('agents take ready work (FR-28)', () => {
  let db: KilnDatabase
  let pglite: PGlite
  let docs: PostgresDocPersistence
  let tracker: Tracker

  beforeEach(async () => {
    ;({ db, pglite } = await migratedDatabase())
    await addOwners('joe')
    docs = new PostgresDocPersistence(pglite)
    tracker = new Tracker({
      grants: testGrants(),
      db,
      docs,
      bus: new MemoryServerBus(),
      now: () => T0,
      log: () => {},
    })
  }, 30_000)

  /** The team KLN with keys: KLN-1 ready, KLN-2 blocked by KLN-3, KLN-4 ready. */
  async function seed() {
    const handle = engine.create()
    const doc = new TeamDoc(handle)
    doc.createTeam({ name: 'Kiln' }, joe)
    doc.giveTeamKey('KLN')
    const issue = (title: string, state: string) => {
      const id = doc.createIssue({ title }, joe)
      doc.set(id, 'time', FULL, joe)
      doc.move(id, state, joe)
      doc.giveKey(id, `KLN-${doc.issues().issues.length}`)
      return id
    }
    const ids = [
      issue('Ready', 'todo'),
      issue('Blocked', 'todo'),
      issue('Blocker', 'started'),
      issue('Ready too', 'todo'),
    ]
    doc.relate(ids[2]!, RelationKind.Blocks, ids[1]!, joe)
    await docs.append(ROOM, TEAM_DOC, b64(handle.encodeUpdate()))
    return ids
  }

  async function server(login = 'joe') {
    const made = serverDeps(db, [], SOURCE)
    const { session } = await createSession(db, { login, node_id: `U_${login}` }, T0)
    const app = createApp({ ...made.deps, tracker })
    const call = (path: string, body: unknown, token = session) =>
      app.fetch(
        new Request(`https://kiln-server.vercel.app${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }),
      )
    return { app, call, logs: made.logs }
  }

  /** An agent token of the owner for the team KLN. */
  async function agentToken(name = 'claude') {
    const { call } = await server()
    const res = await call('/teams/KLN/agents', { name })
    expect(res.status).toBe(200)
    return ((await res.json()) as { token: string }).token
  }

  /** The MCP client of @modelcontextprotocol/sdk on POST /mcp, with an agent token. */
  async function mcp(token: string) {
    const { app } = await server()
    const client = new Client({ name: 'foreman', version: '1.0.0' })
    await client.connect(
      new StreamableHTTPClientTransport(new URL('https://kiln-server.vercel.app/mcp'), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
        fetch: async (input, init) => app.fetch(new Request(input, init)),
      }),
    )
    const tool = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args })
      const [first] = result.content as { type: string; text: string }[]
      return { error: result.isError === true, body: JSON.parse(first!.text) as unknown }
    }
    return { client, tool }
  }

  const stored = async () => new TeamDoc(await loadDoc(docs, ROOM, TEAM_DOC))

  describe('POST /teams/:team/agents', () => {
    it('gives an owner a token for an agent of the team, and keeps only its SHA-256', async () => {
      const token = await agentToken()
      expect(token).toMatch(/^a_[\w-]{32}$/)
      const rows = await db.selectFrom('kiln_agent_tokens').selectAll().execute()
      expect(rows).toEqual([
        expect.objectContaining({ team: 'KLN', agent: 'agent:claude', created_by: 'joe' }),
      ])
      expect(rows[0]!.digest).not.toContain(token)
    })

    it('refuses another user, a bad name and a bad team', async () => {
      const { call } = await server('octocat')
      expect((await call('/teams/KLN/agents', { name: 'claude' })).status).toBe(403)
      const owner = await server()
      expect((await owner.call('/teams/KLN/agents', { name: 'Not A Name' })).status).toBe(400)
      expect((await owner.call('/teams/KLN/agents', {})).status).toBe(400)
      expect((await owner.call('/teams/kln/agents', { name: 'claude' })).status).toBe(404)
    })

    it('gives a new token for the same name, and the old token stops', async () => {
      const old = await agentToken()
      const token = await agentToken()
      const { call } = await server()
      const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' }
      expect((await call('/mcp', list, old)).status).toBe(401)
      expect(token).not.toBe(old)
    })

    it('revokes the token of an agent', async () => {
      const token = await agentToken()
      const { call } = await server()
      expect((await call('/teams/KLN/agents/claude/revoke', {})).status).toBe(204)
      const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' }
      expect((await call('/mcp', list, token)).status).toBe(401)
    })
  })

  describe('POST /mcp', () => {
    it('refuses a request with no agent token, also with the session of a person', async () => {
      const { call } = await server()
      const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' }
      expect((await call('/mcp', list)).status).toBe(401)
      expect((await call('/mcp', list, 'a_unknown')).status).toBe(401)
    })

    it('gives the four tools of an agent', async () => {
      const { client } = await mcp(await agentToken())
      const { tools } = await client.listTools()
      expect(tools.map(t => t.name)).toEqual([
        'kiln_ready_issues',
        'kiln_issue',
        'kiln_take_issue',
        'kiln_comment_issue',
      ])
    })

    it('gives the ready issues in order of rank', async () => {
      await seed()
      const { tool } = await mcp(await agentToken())
      const { error, body } = await tool('kiln_ready_issues', { team: 'KLN' })
      expect(error).toBe(false)
      expect((body as { issues: { key: string }[] }).issues.map(i => i.key)).toEqual([
        'KLN-1',
        'KLN-4',
      ])
    })

    it('refuses a team that is not the team of the token', async () => {
      await seed()
      const { tool } = await mcp(await agentToken())
      expect(await tool('kiln_ready_issues', { team: 'OPS' })).toEqual({
        error: true,
        body: { error: 'This agent token is for the team KLN.' },
      })
      // The arguments are a Millwork value: a team that is not text is a bad request.
      expect(await tool('kiln_ready_issues', { team: 5 })).toEqual({
        error: true,
        body: { error: 'Send { "team": "KLN" }, or no team' },
      })
    })

    it('refuses a tool that it does not have, and bad arguments', async () => {
      await seed()
      const { tool } = await mcp(await agentToken())
      expect(await tool('kiln_merge')).toEqual({
        error: true,
        body: { error: 'No tool kiln_merge' },
      })
      const key = { error: 'Send { "key": "KLN-12" }' }
      expect(await tool('kiln_issue')).toEqual({ error: true, body: key })
      expect(await tool('kiln_take_issue')).toEqual({ error: true, body: key })
      const comment = { error: 'Send { "key": "KLN-12", "body": "<the comment>" }' }
      for (const args of [{ key: 'KLN-1' }, { key: 'KLN-1', body: ' ' }])
        expect(await tool('kiln_comment_issue', args)).toEqual({ error: true, body: comment })
      const missing = { error: 'No issue KLN-99 in the team KLN.' }
      expect(await tool('kiln_issue', { key: 'KLN-99' })).toEqual({ error: true, body: missing })
      expect(await tool('kiln_take_issue', { key: 'KLN-99' })).toEqual({
        error: true,
        body: missing,
      })
    })

    it('gives a failure of the server to the client as an error of the call', async () => {
      const token = await agentToken()
      tracker.agentReadyIssues = async () => {
        throw new Error('the database is down')
      }
      const { tool } = await mcp(token)
      await expect(tool('kiln_ready_issues')).rejects.toThrow('the database is down')
    })

    it('gives one issue by its key', async () => {
      await seed()
      const { tool } = await mcp(await agentToken())
      const { body } = await tool('kiln_issue', { key: 'KLN-2' })
      expect(body).toMatchObject({ key: 'KLN-2', blockedBy: ['KLN-3'], ready: false })
      expect(await tool('kiln_issue', { key: 'KLN-99' })).toEqual({
        error: true,
        body: { error: 'No issue KLN-99 in the team KLN.' },
      })
    })

    it('takes a ready issue as the agent, and refuses a blocked one', async () => {
      const [ready, blocked] = await seed()
      const { tool } = await mcp(await agentToken())
      const { error, body } = await tool('kiln_take_issue', { key: 'KLN-1' })
      expect(error).toBe(false)
      expect(body).toMatchObject({ key: 'KLN-1', state: 'In progress', assignee: 'agent:claude' })
      const doc = await stored()
      expect(doc.history(ready).at(-1)).toMatchObject({
        to: 'started',
        actor: { kind: ActorKind.Agent, id: 'agent:claude' },
      })
      expect(await tool('kiln_take_issue', { key: 'KLN-2' })).toEqual({
        error: true,
        body: {
          error:
            'This issue is not ready: it needs the state Todo, three estimates and no open blocker.',
        },
      })
      expect(doc.issue(blocked!)!.assignee).toBeNull()
    })

    it('takes again an issue that the agent has, after a person moves it back to Todo', async () => {
      const [ready] = await seed()
      const handle = await loadDoc(docs, ROOM, TEAM_DOC)
      const vector = handle.encodeStateVector()
      new TeamDoc(handle).set(ready!, 'assignee', 'agent:claude', joe)
      await docs.append(ROOM, TEAM_DOC, b64(handle.encodeUpdate(vector)))
      const { tool } = await mcp(await agentToken())
      const { error, body } = await tool('kiln_take_issue', { key: 'KLN-1' })
      expect(error).toBe(false)
      expect(body).toMatchObject({ key: 'KLN-1', state: 'In progress', assignee: 'agent:claude' })
    })

    it('writes a comment of the agent into the text of the issue', async () => {
      const [ready] = await seed()
      const { tool } = await mcp(await agentToken())
      const { error, body } = await tool('kiln_comment_issue', {
        key: 'KLN-1',
        body: 'I opened the stack.',
      })
      expect(error).toBe(false)
      expect(body).toMatchObject({ key: 'KLN-1', by: 'agent:claude' })
      const text: DocHandle = await loadDoc(docs, ROOM, issueTextDoc(ready!))
      const comments = text.map(AGENT_COMMENTS).entries()
      expect(comments.map(([, value]) => value)).toEqual([
        expect.objectContaining({ body: 'I opened the stack.', by: 'agent:claude' }),
      ])
      const threads = text.map(AGENT_THREADS).entries()
      expect(threads).toHaveLength(1)
      expect(await tool('kiln_comment_issue', { key: 'KLN-1', body: '' })).toMatchObject({
        error: true,
      })
    })
  })

  describe('the limits of an agent', () => {
    it('refuses a comment over 10 KB', async () => {
      await seed()
      const { tool } = await mcp(await agentToken())
      const refused = { error: true, body: { error: 'A comment of an agent has 10 KB or less.' } }
      const long = await tool('kiln_comment_issue', { key: 'KLN-1', body: 'x'.repeat(10_241) })
      expect(long).toEqual(refused)
      // The limit counts the bytes of UTF-8: 5,121 letters é are 10,242 bytes.
      const wide = await tool('kiln_comment_issue', { key: 'KLN-1', body: 'é'.repeat(5_121) })
      expect(wide).toEqual(refused)
    })

    it('gives no ready issue of a Linear-backed team, and refuses a take and a comment', async () => {
      await seed()
      const linear = engine.create()
      linear.map('team').set('backing', 'linear')
      await docs.append(ROOM, TEAM_DOC, b64(linear.encodeUpdate()))
      const { tool } = await mcp(await agentToken())
      expect((await tool('kiln_ready_issues')).body).toEqual({ team: 'KLN', issues: [] })
      const refused = {
        error: true,
        body: {
          error:
            'Linear backs this team. Kiln sends each edit to Linear, so this team needs the network.',
        },
      }
      expect(await tool('kiln_take_issue', { key: 'KLN-1' })).toEqual(refused)
      expect(await tool('kiln_comment_issue', { key: 'KLN-1', body: 'Hi' })).toEqual(refused)
    })

    it('refuses an update of an issue text from an agent in the room', async () => {
      const [ready] = await seed()
      const user = { id: 'agent:claude', nodeId: '', agentTeam: 'KLN' }
      const text = engine.create()
      text.map('dovetail:comments').set('t/c', { body: 'x' })
      const context = { user, session: 'a_1', room: ROOM, doc: issueTextDoc(ready!) }
      expect(await tracker.validateUpdate(text.encodeUpdate(), context)).toBe(false)
    })
  })

  describe('an agent in the room of its team', () => {
    it('authenticates an agent token, and lets it join its own team only', async () => {
      const token = await agentToken()
      const hooks = roomHooks(db, () => T0, testGrants())
      const user = await hooks.authenticate(token)
      expect(user).toEqual({ id: 'agent:claude', nodeId: '', agentTeam: 'KLN' })
      expect(await hooks.authorize(user, ROOM, 'write')).toBe(true)
      expect(await hooks.authorize(user, 'team:OPS', 'join')).toBe(false)
    })

    it('refuses an update of the agent that sets the state Done, and no peer gets it', async () => {
      const [ready] = await seed()
      await addMembers(db, [{ team: 'KLN', login: 'joe' }])
      const token = await agentToken()
      const { session } = await createSession(db, { login: 'joe', node_id: 'U_joe' }, T0)
      const logs: string[] = []
      const { server: rooms, tracker: roomTracker } = await createRooms({
        grants: testGrants(),
        db,
        stores: pglite,
        listener: pglite,
        now: () => T0,
        log: line => void logs.push(line),
      })
      try {
        const agent = connect(rooms)
        const person = connect(rooms)
        agent.send({ type: 'hello', versions: [1], token })
        person.send({ type: 'hello', versions: [1], token: session })
        await vi.waitFor(() => expect(person.got.some(m => m.type === 'welcome')).toBe(true))
        agent.send({ type: 'join', id: 'j1', room: ROOM })
        person.send({ type: 'join', id: 'j2', room: ROOM })
        await vi.waitFor(() => expect(agent.got.some(m => m.type === 'ack')).toBe(true))
        const before = person.got.length
        const base = await loadDoc(docs, ROOM, TEAM_DOC)
        const copy = engine.load(base.snapshot())
        const vector = copy.encodeStateVector()
        // The agent takes the issue and writes the move in its own name, so only the Done rule
        // refuses it.
        copy.map('issues').set(`${ready}/assignee`, 'agent:claude')
        copy.map('issues').set(`${ready}/state`, 'done')
        copy.map('events').set(`${ready}/e1`, {
          from: 'todo',
          to: 'done',
          at: T0,
          actor: { kind: 'agent', id: 'agent:claude' },
        })
        const done = copy.encodeUpdate(vector)
        agent.send({ type: 'doc-update', room: ROOM, doc: TEAM_DOC, update: b64(done) })
        await vi.waitFor(() =>
          expect(agent.got.some(m => m.type === 'error' && m.code === 'invalid-message')).toBe(
            true,
          ),
        )
        await roomTracker.idle()
        expect(person.got.slice(before).filter(m => m.type === 'doc-update')).toEqual([])
        expect((await stored()).issue(ready!)!.state).toBe('todo')
        expect(logs.join('\n')).toContain('agent-done')
      } finally {
        rooms.close()
      }
    }, 30_000)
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
