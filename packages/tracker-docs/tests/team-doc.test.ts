// The tests of the team document (Kiln Tracker WI-11) run on the Yjs engine of Dovetail (DEC-12).
import { describe, expect, it } from 'vitest'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { DocHandle } from '@dovetail-ts/crdt'
import { StateCategory } from '@kiln/tracker'
import {
  ActorKind,
  checkUpdate,
  DocProblem,
  DocRefused,
  Priority,
  RelationKind,
  SERVER_ACTOR,
  TeamDoc,
  TEAM_DOC,
  issueTextDoc,
  IssueDimension,
  NO_FILTERS,
  ViewLayout,
  type Author,
} from '@kiln/tracker-docs'

const engine = yjsEngine({ now: () => 0 })
const ana: Author = { actor: { kind: ActorKind.Person, id: 'ana' }, at: 1000, origin: 'ana' }
const bo: Author = { actor: { kind: ActorKind.Person, id: 'bo' }, at: 2000, origin: 'bo' }
const agent: Author = { actor: { kind: ActorKind.Agent, id: 'claude' }, at: 3000, origin: 'agent' }

const ID_A = '00000000-0000-4000-8000-00000000000a'
const ID_B = '00000000-0000-4000-8000-00000000000b'
const ID_C = '00000000-0000-4000-8000-00000000000c'

function team(): TeamDoc {
  const doc = new TeamDoc(engine.create())
  doc.createTeam({ name: 'Kiln' }, ana)
  return doc
}

/** A second peer with the same state, as a tab that synced before it went offline. */
function peer(of: TeamDoc): TeamDoc {
  return new TeamDoc(engine.load(of.doc.snapshot()))
}

/** The update that `change` makes on a copy of `of`, as a client sends it. */
function updateOf(of: DocHandle, change: (doc: TeamDoc) => void): Uint8Array {
  const copy = engine.load(of.snapshot())
  const before = copy.encodeStateVector()
  change(new TeamDoc(copy))
  return copy.encodeUpdate(before)
}

function sync(a: TeamDoc, b: TeamDoc) {
  a.doc.applyUpdate(b.doc.encodeUpdate(a.doc.encodeStateVector()))
  b.doc.applyUpdate(a.doc.encodeUpdate(b.doc.encodeStateVector()))
}

const problems = (list: { problem: DocProblem }[]) => list.map(p => p.problem)

describe('the names of the documents', () => {
  it('uses the names of the room protocol', () => {
    expect(TEAM_DOC).toBe('issues')
    expect(issueTextDoc(ID_A)).toBe(`issue:${ID_A}`)
  })
})

describe('teams (FR-8)', () => {
  it('gives a new team the default workflow, and no scale: an estimate is in days', () => {
    const t = team().team()
    expect(t.name).toBe('Kiln')
    expect(t.key).toBeNull()
    expect(t).not.toHaveProperty('scale')
    expect(t.workflow.map(s => s.category)).toEqual([
      StateCategory.Triage,
      StateCategory.Backlog,
      StateCategory.Todo,
      StateCategory.Started,
      StateCategory.Review,
      StateCategory.Done,
      StateCategory.InRelease,
      StateCategory.Live,
      StateCategory.Canceled,
    ])
  })
})

describe('issues (FR-9 and FR-37)', () => {
  it('shows KLN-new until the server gives the key', () => {
    const doc = team()
    doc.giveTeamKey('KLN')
    const id = doc.createIssue({ title: 'Stick edits' }, ana)
    expect(doc.displayKey(id)).toBe('KLN-new')
    doc.giveKey(id, 'KLN-23')
    expect(doc.displayKey(id)).toBe('KLN-23')
    expect(doc.issue(id)).toMatchObject({
      id,
      key: 'KLN-23',
      title: 'Stick edits',
      state: 'triage',
      priority: Priority.None,
      createdAt: 1000,
      createdBy: 'ana',
    })
  })

  it('gives each new issue a permanent ID', () => {
    const doc = team()
    const a = doc.createIssue({ title: 'A' }, ana)
    const b = doc.createIssue({ title: 'B' }, ana)
    expect(a).not.toBe(b)
    expect(a).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('refuses a move out of Triage with no minimum', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.set(id, 'time', { min: null, median: 3, max: 5 }, ana)
    expect(() => doc.move(id, 'todo', ana)).toThrow(DocRefused)
    try {
      doc.move(id, 'todo', ana)
    } catch (error) {
      expect(problems((error as DocRefused).problems)).toEqual([DocProblem.Estimate])
    }
    expect(doc.issue(id)!.state).toBe('triage')
    doc.set(id, 'time', { min: 2, median: 3, max: 5 }, ana)
    doc.move(id, 'todo', ana)
    expect(doc.issue(id)!.state).toBe('todo')
  })

  it('refuses a value that does not fit its field', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    expect(() => doc.set(id, 'priority', 'very', ana)).toThrow(DocRefused)
    expect(() => doc.set(id, 'title', '', ana)).toThrow(DocRefused)
    expect(() => doc.move(id, 'nowhere', ana)).toThrow(DocRefused)
    doc.set(id, 'priority', Priority.High.value, ana)
    expect(doc.issue(id)!.priority).toBe(Priority.High)
  })

  it('drops the fields and the issues that a bad peer wrote', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.doc.map('issues').set(`${id}/priority`, 42)
    doc.doc.map('issues').set(`${ID_B}/title`, 7)
    const { issues, dropped } = doc.issues()
    expect(issues.map(i => i.id)).toEqual([id])
    expect(issues[0]!.priority).toBe(Priority.None)
    expect(dropped).toBe(2)
  })

  it('reads the estimate in days from the field time, and ignores an old estimate in points', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A', estimate: { min: 1, median: 2, max: 4 } }, ana)
    doc.doc.map('issues').set(`${id}/estimate`, { min: 3, median: 5, max: 8 })

    const { issues, dropped } = doc.issues()

    expect(doc.doc.map('issues').get(`${id}/time`)).toEqual({ min: 1, median: 2, max: 4 })
    expect(issues[0]!.estimate).toEqual({ min: 1, median: 2, max: 4 })
    expect(dropped).toBe(0)
  })

  it('gives an issue with only an old estimate in points no estimate', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.doc.map('issues').set(`${id}/estimate`, { min: 3, median: 5, max: 8 })

    expect(doc.issue(id)!.estimate).toEqual({ min: null, median: null, max: null })
  })
})

describe('ranks', () => {
  it('lists the issues by rank, then by ID', () => {
    const doc = team()
    const first = doc.createIssue({ id: ID_C, title: 'C' }, ana)
    const last = doc.createIssue({ id: ID_A, title: 'A', after: first }, ana)
    const middle = doc.createIssue({ id: ID_B, title: 'B', after: first, before: last }, ana)
    expect(doc.issues().issues.map(i => i.id)).toEqual([first, middle, last])
  })
})

describe('relations (FR-10)', () => {
  it('keeps two blockers that two offline peers add', () => {
    const one = team()
    const target = one.createIssue({ id: ID_A, title: 'KLN-21' }, ana)
    one.createIssue({ id: ID_B, title: 'KLN-14' }, ana)
    one.createIssue({ id: ID_C, title: 'KLN-15' }, ana)
    const two = peer(one)
    one.relate(ID_B, RelationKind.Blocks, target, ana)
    two.relate(ID_C, RelationKind.Blocks, target, bo)
    sync(one, two)
    for (const doc of [one, two])
      expect(
        doc
          .relations(target)
          .map(r => r.from)
          .sort(),
      ).toEqual([ID_B, ID_C])
  })

  it('refuses a relation that points at a key', () => {
    const doc = team()
    expect(() => doc.relate('KLN-14', RelationKind.Blocks, ID_A, ana)).toThrow(DocRefused)
  })
})

describe('the history of states (FR-11)', () => {
  it('records the old state, the new state, the time and the actor', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.set(id, 'time', { min: 1, median: 2, max: 3 }, ana)
    doc.move(id, 'todo', ana)
    doc.set(id, 'assignee', 'claude', agent)
    doc.move(id, 'started', agent)
    expect(doc.history(id)).toEqual([
      {
        issue: id,
        event: expect.any(String),
        from: 'triage',
        to: 'todo',
        at: 1000,
        actor: ana.actor,
      },
      {
        issue: id,
        event: expect.any(String),
        from: 'todo',
        to: 'started',
        at: 3000,
        actor: agent.actor,
      },
    ])
  })

  it('gives the history of each issue with no ID, for the projection of the server', () => {
    const doc = team()
    const a = doc.createIssue({ title: 'A' }, ana)
    const b = doc.createIssue({ title: 'B' }, bo)
    doc.move(b, 'triage', bo)
    doc.move(a, 'triage', ana)
    expect(doc.history().map(change => [change.issue, change.at])).toEqual([
      [a, 1000],
      [b, 2000],
    ])
    expect(new Set(doc.history().map(change => change.event)).size).toBe(2)
  })

  it('keeps the history when a person undoes a move (FR-31)', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.set(id, 'time', { min: 1, median: 2, max: 3 }, ana)
    const undo = doc.doc.undoScope!('bo')
    doc.move(id, 'todo', bo)
    undo.undo()
    expect(doc.issue(id)!.state).toBe('triage')
    expect(doc.history(id)).toHaveLength(1)
  })
})

describe('undo of one person (FR-31)', () => {
  it('takes back only the change of that person', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    const undo = doc.doc.undoScope!('ana')
    doc.set(id, 'title', 'By Ana', ana)
    doc.set(id, 'assignee', 'bo', bo)
    undo.undo()
    expect(doc.issue(id)).toMatchObject({ title: 'A', assignee: 'bo' })
  })
})

describe('checkUpdate, for validateUpdate of the server', () => {
  it('lets a good update of a person in', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    const update = updateOf(doc.doc, d => d.set(id, 'title', 'B', bo))
    expect(checkUpdate(doc.doc, update, ana.actor)).toEqual([])
  })

  it('refuses a saved view of a person from another person (WI-20)', () => {
    const doc = team()
    const id = doc.saveView(
      {
        name: 'Mine',
        owner: 'ana',
        layout: ViewLayout.Table,
        group: IssueDimension.State,
        swimlanes: null,
        columns: [],
        filters: NO_FILTERS,
      },
      ana,
    )
    const update = updateOf(doc.doc, d => d.doc.map('views').delete(id))
    expect(problems(checkUpdate(doc.doc, update, bo.actor))).toEqual([DocProblem.NotYou])
    expect(checkUpdate(doc.doc, update, ana.actor)).toEqual([])
  })

  it('reads the old keys of each issue, so a search finds an old key (FR-37, FR-22)', () => {
    const doc = team()
    const a = doc.createIssue({ title: 'A' }, ana)
    const b = doc.createIssue({ title: 'B' }, ana)
    doc.addAlias('OLD-1', a)
    doc.addAlias('OPS-7', a)
    doc.addAlias('OLD-2', b)
    expect(doc.aliases()).toEqual(
      new Map([
        [a, ['OLD-1', 'OPS-7']],
        [b, ['OLD-2']],
      ]),
    )
  })

  it('refuses a key or an alias from a client, and lets the server write them', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    const key = updateOf(doc.doc, d => d.giveKey(id, 'KLN-1'))
    const alias = updateOf(doc.doc, d => d.addAlias('OLD-1', id))
    const teamKey = updateOf(doc.doc, d => d.giveTeamKey('KLN'))
    for (const update of [key, alias, teamKey]) {
      expect(problems(checkUpdate(doc.doc, update, ana.actor))).toEqual([DocProblem.ServerOnly])
      expect(checkUpdate(doc.doc, update, SERVER_ACTOR)).toEqual([])
    }
  })

  it('refuses a change or a delete of an old change of state', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.set(id, 'time', { min: 1, median: 2, max: 3 }, ana)
    doc.move(id, 'todo', ana)
    const [event] = doc.doc.map('events').entries()
    const changed = updateOf(doc.doc, d =>
      d.doc.map('events').set(event![0], { ...(event![1] as object), to: 'done' }),
    )
    const deleted = updateOf(doc.doc, d => d.doc.map('events').delete(event![0]))
    for (const update of [changed, deleted])
      expect(problems(checkUpdate(doc.doc, update, SERVER_ACTOR))).toEqual([
        DocProblem.HistoryChanged,
      ])
  })

  it('refuses a move out of Triage with a short estimate, as the form does', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    const update = updateOf(doc.doc, d => d.doc.map('issues').set(`${id}/state`, 'todo'))
    expect(problems(checkUpdate(doc.doc, update, ana.actor))).toEqual([DocProblem.Estimate])
  })

  it('refuses a relation or an event that points at a key, and a bad value', () => {
    const doc = team()
    const relation = updateOf(doc.doc, d =>
      d.doc.map('relations').set(`KLN-14/blocks/${ID_A}`, { by: 'ana', at: 1 }),
    )
    const event = updateOf(doc.doc, d =>
      d.doc.map('events').set(`KLN-14/${ID_B}`, {
        from: null,
        to: 'todo',
        at: 1,
        actor: { kind: 'person', id: 'ana' },
      }),
    )
    const value = updateOf(doc.doc, d => d.doc.map('issues').set(`${ID_A}/labels`, 'bug'))
    expect(problems(checkUpdate(doc.doc, relation, ana.actor))).toEqual([DocProblem.NotAnId])
    expect(problems(checkUpdate(doc.doc, event, ana.actor))).toEqual([DocProblem.NotAnId])
    expect(problems(checkUpdate(doc.doc, value, ana.actor))).toEqual([DocProblem.BadValue])
  })

  it('leaves the document as it was', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    const before = doc.doc.snapshot()
    checkUpdate(
      doc.doc,
      updateOf(doc.doc, d => d.giveKey(id, 'KLN-1')),
      ana.actor,
    )
    expect(doc.doc.snapshot()).toEqual(before)
  })
})

describe('the actor of a change', () => {
  it('refuses an event, a relation or an issue in the name of another actor', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.createIssue({ id: ID_B, title: 'B' }, ana)
    const benchdog = updateOf(doc.doc, d =>
      d.doc.map('events').set(`${id}/${ID_C}`, {
        from: 'triage',
        to: 'backlog',
        at: 1,
        actor: { kind: 'benchdog', id: 'benchdog' },
      }),
    )
    const relation = updateOf(doc.doc, d => d.relate(ID_B, RelationKind.Blocks, id, bo))
    const issue = updateOf(doc.doc, d => d.createIssue({ title: 'C' }, bo))
    for (const update of [benchdog, relation, issue])
      expect(problems(checkUpdate(doc.doc, update, ana.actor))).toEqual([DocProblem.NotYou])
    expect(checkUpdate(doc.doc, benchdog, SERVER_ACTOR)).toEqual([])
    expect(checkUpdate(doc.doc, relation, bo.actor)).toEqual([])
  })

  it('refuses a move to Done by an agent (FR-28)', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.set(id, 'time', { min: 1, median: 2, max: 3 }, ana)
    doc.move(id, 'review', ana)
    doc.set(id, 'assignee', 'claude', ana)
    expect(() => doc.move(id, 'done', agent)).toThrow(DocRefused)
    const update = updateOf(doc.doc, d => d.move(id, 'done', ana))
    expect(checkUpdate(doc.doc, update, ana.actor)).toEqual([])
    doc.move(id, 'started', agent)
    expect(doc.issue(id)!.state).toBe('started')
  })

  it('refuses a move by an agent past Done, to In release or Live (FR-28)', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.set(id, 'time', { min: 1, median: 2, max: 3 }, ana)
    doc.move(id, 'review', ana)
    doc.set(id, 'assignee', 'claude', ana)
    for (const state of ['in-release', 'live']) {
      expect(() => doc.move(id, state, agent)).toThrow(DocRefused)
      const update = updateOf(doc.doc, d => d.move(id, state, { ...agent, actor: SERVER_ACTOR }))
      expect(problems(checkUpdate(doc.doc, update, agent.actor))).toContain(DocProblem.AgentDone)
    }
  })

  it('lets an agent take an issue, move it to In progress or In review, and nothing more (FR-28)', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.set(id, 'time', { min: 1, median: 2, max: 3 }, ana)
    doc.move(id, 'todo', ana)
    doc.set(id, 'assignee', 'claude', agent)
    doc.move(id, 'started', agent)
    doc.move(id, 'review', agent)
    expect(doc.issue(id)).toMatchObject({ assignee: 'claude', state: 'review' })

    // A person writes each change below, and the agent sends it, so the writers do not throw.
    const refused = (change: (d: TeamDoc) => void) =>
      problems(checkUpdate(doc.doc, updateOf(doc.doc, change), agent.actor))
    expect(refused(d => d.set(id, 'assignee', 'ana', ana))).toEqual([DocProblem.AgentOnly])
    expect(refused(d => d.set(id, 'title', 'B', ana))).toEqual([DocProblem.AgentOnly])
    expect(refused(d => d.set(id, 'time', { min: 1, median: 1, max: 1 }, ana))).toEqual([
      DocProblem.AgentOnly,
    ])
    expect(refused(d => d.move(id, 'canceled', ana))).toContain(DocProblem.AgentOnly)
    expect(refused(d => d.move(id, 'todo', ana))).toContain(DocProblem.AgentOnly)
    expect(refused(d => d.deleteIssue(id, ana))).toContain(DocProblem.AgentOnly)
    expect(refused(d => d.createIssue({ title: 'C' }, ana))).toContain(DocProblem.AgentOnly)
    expect(refused(d => d.relate(id, RelationKind.Blocks, ID_B, ana))).toEqual([
      DocProblem.AgentOnly,
    ])
    expect(refused(d => d.subscribe(id, ana))).toEqual([DocProblem.AgentOnly])
    // An agent lets an issue go: the assignee goes from itself to nobody.
    expect(refused(d => d.set(id, 'assignee', null, agent))).toEqual([])
    expect(DocProblem.AgentOnly.word).toBe(
      'An agent only takes an issue and moves it to In progress or In review.',
    )
  })

  it('refuses an agent the issue of another, and a move of an issue that it does not have (FR-28)', () => {
    const doc = team()
    const mine = doc.createIssue({ title: 'Mine' }, ana)
    const anas = doc.createIssue({ title: 'Of Ana' }, ana)
    const free = doc.createIssue({ title: 'Nobody' }, ana)
    for (const id of [mine, anas, free]) {
      doc.set(id, 'time', { min: 1, median: 2, max: 3 }, ana)
      doc.move(id, 'todo', ana)
    }
    doc.set(anas, 'assignee', 'ana', ana)
    doc.set(mine, 'assignee', 'claude', agent)
    const refused = (change: (d: TeamDoc) => void) =>
      problems(checkUpdate(doc.doc, updateOf(doc.doc, change), agent.actor))
    // The take of a person's issue: the agent cannot put itself in the place of Ana.
    expect(refused(d => d.set(anas, 'assignee', 'claude', ana))).toEqual([DocProblem.AgentOnly])
    // A move of an issue of Ana, or of an issue of nobody, is not for the agent.
    expect(refused(d => d.move(anas, 'started', ana))).toContain(DocProblem.AgentOnly)
    expect(refused(d => d.move(free, 'started', ana))).toContain(DocProblem.AgentOnly)
    // Its own issue, or a take and a move in one update, is.
    expect(refused(d => d.move(mine, 'started', ana))).not.toContain(DocProblem.AgentOnly)
    const take = (d: TeamDoc) => {
      d.set(free, 'assignee', 'claude', ana)
      d.move(free, 'started', ana)
    }
    expect(refused(take)).not.toContain(DocProblem.AgentOnly)
  })

  it('refuses a move by a person to In release or Live: GitHub and Benchdog move them', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.set(id, 'time', { min: 1, median: 2, max: 3 }, ana)
    doc.move(id, 'done', ana)
    const benchdog: Author = { actor: { kind: ActorKind.Benchdog, id: 'benchdog' }, at: 4000 }
    for (const state of ['in-release', 'live']) {
      expect(() => doc.move(id, state, ana)).toThrow(DocRefused)
      const update = updateOf(doc.doc, d => d.move(id, state, benchdog))
      expect(problems(checkUpdate(doc.doc, update, ana.actor))).toContain(DocProblem.ReleaseStage)
      expect(checkUpdate(doc.doc, update, SERVER_ACTOR)).toEqual([])
    }
    doc.move(id, 'live', benchdog)
    expect(doc.issue(id)!.state).toBe('live')
    expect(DocProblem.ReleaseStage.word).toBe(
      'In release and Live come from GitHub and Benchdog. A person does not move an issue there.',
    )
  })

  it('refuses a change of the author or the time of creation of an issue', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    expect(() => doc.set(id, 'createdBy', 'bo', bo)).toThrow(DocRefused)
    expect(() => doc.set(id, 'createdAt', 5, ana)).toThrow(DocRefused)
    const update = updateOf(doc.doc, d => d.doc.map('issues').set(`${id}/createdBy`, 'bo'))
    expect(problems(checkUpdate(doc.doc, update, bo.actor))).toEqual([DocProblem.Created])
    expect(doc.issue(id)!.createdBy).toBe('ana')
  })
})

describe('no update is lost (NFR-4)', () => {
  it('merges 10 offline updates of two tabs to the same state', () => {
    const one = team()
    const id = one.createIssue({ title: 'A' }, ana)
    const two = peer(one)
    for (let n = 0; n < 5; n++) {
      one.set(id, 'labels', [`one-${n}`], ana)
      two.createIssue({ title: `Two ${n}` }, bo)
    }
    sync(one, two)
    expect(one.doc.snapshot()).toEqual(two.doc.snapshot())
    expect(one.issues().issues).toHaveLength(6)
    expect(two.issue(id)!.labels).toEqual(['one-4'])
  })
})
