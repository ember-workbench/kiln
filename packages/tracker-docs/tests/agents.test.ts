// The work of an agent (Kiln Tracker FR-28, WI-25): the ready issues, one issue by its key, and
// the take of an issue.
import { describe, expect, it } from 'vitest'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import {
  ActorKind,
  agentIssue,
  findIssueByKey,
  readyIssues,
  RelationKind,
  TakeProblem,
  takeIssue,
  TeamDoc,
  type Author,
} from '@kiln/tracker-docs'

const engine = yjsEngine({ now: () => 0 })
const ana: Author = { actor: { kind: ActorKind.Person, id: 'ana' }, at: 1000, origin: 'ana' }
const claude: Author = {
  actor: { kind: ActorKind.Agent, id: 'agent:claude' },
  at: 5000,
  origin: 'server',
}
const FULL = { min: 1, median: 2, max: 3 }

/** A team with keys: KLN-1 to KLN-5, in this rank order. */
function team() {
  const doc = new TeamDoc(engine.create())
  doc.createTeam({ name: 'Kiln' }, ana)
  doc.giveTeamKey('KLN')
  const issue = (title: string, state: string, estimate = FULL) => {
    const id = doc.createIssue({ title }, ana)
    doc.set(id, 'time', estimate, ana)
    if (state !== 'triage') doc.move(id, state, ana)
    doc.giveKey(id, `KLN-${doc.issues().issues.length}`)
    return id
  }
  const ready = issue('Ready', 'todo')
  const blocked = issue('Blocked', 'todo')
  const blocker = issue('Blocker', 'started')
  const backlog = issue('Not ready yet', 'backlog')
  const second = issue('Ready too', 'todo')
  doc.relate(blocker, RelationKind.Blocks, blocked, ana)
  return { doc, ready, blocked, blocker, backlog, second }
}

describe('readyIssues (FR-28)', () => {
  it('gives the issues in Todo with no open blocker, by rank, also with no estimate', () => {
    const { doc, ready, second } = team()
    doc.set(second, 'time', { min: null, median: null, max: null }, ana)
    expect(readyIssues(doc).map(i => i.id)).toEqual([ready, second])
  })

  it('gives a blocked issue when its blocker is Done', () => {
    const { doc, ready, blocked, blocker, second } = team()
    doc.move(blocker, 'review', ana)
    doc.move(blocker, 'done', ana)
    expect(readyIssues(doc).map(i => i.id)).toEqual([ready, blocked, second])
  })

  it('leaves out an issue that somebody took', () => {
    const { doc, ready, second } = team()
    doc.set(ready, 'assignee', 'ana', ana)
    expect(readyIssues(doc).map(i => i.id)).toEqual([second])
  })
})

describe('findIssueByKey and agentIssue', () => {
  it('finds an issue by its key or by an old key, and gives its plain fields', () => {
    const { doc, blocked, blocker } = team()
    expect(findIssueByKey(doc, 'KLN-2')?.id).toBe(blocked)
    doc.addAlias('OLD-9', blocked)
    expect(findIssueByKey(doc, 'OLD-9')?.id).toBe(blocked)
    expect(findIssueByKey(doc, 'KLN-99')).toBeNull()
    expect(agentIssue(doc, findIssueByKey(doc, 'KLN-2')!)).toEqual({
      key: 'KLN-2',
      title: 'Blocked',
      state: 'Todo',
      priority: 'none',
      estimate: FULL,
      assignee: null,
      labels: [],
      project: null,
      cycle: null,
      blockedBy: ['KLN-3'],
      ready: false,
    })
    expect(agentIssue(doc, doc.issue(blocker)!).blockedBy).toEqual([])
  })
})

describe('takeIssue (FR-28)', () => {
  it('assigns a ready issue to the agent and moves it to In progress, as the agent', () => {
    const { doc, ready } = team()
    expect(takeIssue(doc, ready, claude)).toBeNull()
    expect(doc.issue(ready)).toMatchObject({ assignee: 'agent:claude', state: 'started' })
    expect(doc.history(ready).at(-1)).toMatchObject({ to: 'started', actor: claude.actor })
    // A second take by the same agent changes nothing.
    expect(takeIssue(doc, ready, claude)).toBeNull()
    expect(doc.history(ready)).toHaveLength(2)
  })

  it('refuses an issue that is not ready, or that another took', () => {
    const { doc, blocked, backlog, second } = team()
    expect(takeIssue(doc, blocked, claude)).toBe(TakeProblem.NotReady)
    expect(takeIssue(doc, backlog, claude)).toBe(TakeProblem.NotReady)
    doc.set(second, 'assignee', 'ana', ana)
    expect(takeIssue(doc, second, claude)).toBe(TakeProblem.Taken)
    expect(doc.issue(second)!.state).toBe('todo')
    expect(TakeProblem.Taken.word).toBe('Another person or agent has this issue.')
  })
})
