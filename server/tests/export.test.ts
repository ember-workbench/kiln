// FR-13 of the Kiln Tracker PRD: GET /api/export gives each record of the workspace from the
// projection, with the history of the states, and the snapshot of each document. Owners only.
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryServerBus } from '@dovetail-ts/server'
import { PostgresDocPersistence } from '@dovetail-ts/server/postgres'
import { readValue } from '@kiln/github'
import type { KilnDatabase } from '@kiln/db'
import { ActorKind, RelationKind, TeamDoc, TEAM_DOC, type Author } from '@kiln/tracker-docs'
import { createApp } from '../src/app.ts'
import { ExportValue } from '../src/export.ts'
import { createSession } from '../src/sessions.ts'
import { ENGINE, Tracker } from '../src/tracker.ts'
import { addOwners, ENV, migratedDatabase, ORIGIN, serverDeps, T0, testGrants } from './support.ts'

const OWNERS = ENV
const ana: Author = { actor: { kind: ActorKind.Person, id: 'ana' }, at: T0, origin: 'ana' }
const ID_A = '00000000-0000-4000-8000-00000000000a'
const ID_B = '00000000-0000-4000-8000-00000000000b'

describe('GET /export', () => {
  let db: KilnDatabase
  let docs: PostgresDocPersistence

  beforeEach(async () => {
    const database = await migratedDatabase()
    db = database.db
    await addOwners('ana')
    docs = new PostgresDocPersistence(database.pglite)
    const tracker = new Tracker({
      grants: testGrants(),
      db,
      docs,
      bus: new MemoryServerBus(),
      now: () => T0,
      log: () => {},
    })
    const doc = new TeamDoc(ENGINE.create())
    doc.createTeam({ name: 'Kiln' }, ana)
    doc.createIssue({ id: ID_A, title: 'A', estimate: { min: 1, median: 2, max: 3 } }, ana)
    doc.createIssue({ id: ID_B, title: 'B' }, ana)
    doc.relate(ID_A, RelationKind.Blocks, ID_B, ana)
    doc.move(ID_A, 'todo', ana)
    await tracker.docs.append(
      'team:KLN',
      TEAM_DOC,
      Buffer.from(doc.doc.encodeUpdate()).toString('base64'),
    )
    const text = ENGINE.create()
    text.map('dovetail:threads').set('t1', 'a comment')
    await tracker.docs.append(
      'team:KLN',
      `issue:${ID_A}`,
      Buffer.from(text.encodeUpdate()).toString('base64'),
    )
    await tracker.idle()
  }, 30_000)

  const get = async (login: string | null) => {
    const { deps } = serverDeps(db, [], OWNERS)
    const headers: Record<string, string> = { origin: ORIGIN }
    if (login)
      headers.authorization = `Bearer ${(await createSession(db, { login, node_id: `U_${login}` }, T0)).session}`
    return createApp(deps).request('/export', { headers })
  }

  it('answers 401 with no session and 403 for a user who is not an owner', async () => {
    expect((await get(null)).status).toBe(401)
    expect((await get('bo')).status).toBe(403)
  })

  it('gives each team, issue, relation, change of state and snapshot to an owner', async () => {
    const res = await get('ana')
    expect(res.status).toBe(200)
    const read = readValue(ExportValue, await res.json())
    expect(read.dropped).toEqual([])
    const answer = read.value
    expect(answer.workspace).toBe('kiln')
    expect(answer.teams).toMatchObject([
      { team: 'KLN', key: 'KLN', name: 'Kiln', scale: [1, 2, 3, 5, 8, 13, 21] },
    ])
    expect(
      answer.issues.map(issue => [
        issue.key,
        issue.title,
        issue.state,
        [issue.estimate.min, issue.estimate.median, issue.estimate.max],
      ]),
    ).toEqual([
      ['KLN-1', 'A', 'todo', [1, 2, 3]],
      ['KLN-2', 'B', 'triage', [null, null, null]],
    ])
    expect(answer.relations).toMatchObject([
      { from: ID_A, kind: 'blocks', to: ID_B, by: 'ana', at: T0 },
    ])
    expect(answer.changes).toMatchObject([
      { issue: ID_A, from: 'triage', to: 'todo', at: T0, actor: { kind: 'person', id: 'ana' } },
    ])
    expect(answer.snapshots.map(s => [s.room, s.doc])).toEqual([
      ['team:KLN', TEAM_DOC],
      ['team:KLN', `issue:${ID_A}`],
    ])
    const text = ENGINE.load(new Uint8Array(Buffer.from(answer.snapshots[1]!.snapshot, 'base64')))
    expect(text.map('dovetail:threads').get('t1')).toBe('a comment')
    const team = new TeamDoc(
      ENGINE.load(new Uint8Array(Buffer.from(answer.snapshots[0]!.snapshot, 'base64'))),
    )
    expect(team.issue(ID_A)!.key).toBe('KLN-1')
  })
})
