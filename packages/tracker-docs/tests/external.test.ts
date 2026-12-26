// Linear-backed teams and the imports of other trackers (Kiln Tracker FR-27, WI-24).
import { describe, expect, it } from 'vitest'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { StateCategory } from '@kiln/tracker'
import {
  ActorKind,
  Backing,
  checkUpdate,
  DocProblem,
  DocRefused,
  importIssues,
  linearAuthor,
  linkLinear,
  mirrorIssue,
  Priority,
  TeamDoc,
  type Author,
  type ExternalIssue,
} from '@kiln/tracker-docs'

const engine = yjsEngine({ now: () => 0 })
const joe: Author = { actor: { kind: ActorKind.Person, id: 'joe' }, at: 1000, origin: 'joe' }
const linear = linearAuthor(2000)

const STATES = [
  { id: '0b1f8a42-7c55-4c1e-9b0a-1f0c2a3d4e01', name: 'Triage', category: StateCategory.Triage },
  { id: '0b1f8a42-7c55-4c1e-9b0a-1f0c2a3d4e02', name: 'Todo', category: StateCategory.Todo },
  {
    id: '0b1f8a42-7c55-4c1e-9b0a-1f0c2a3d4e03',
    name: 'In Progress',
    category: StateCategory.Started,
  },
  { id: '0b1f8a42-7c55-4c1e-9b0a-1f0c2a3d4e04', name: 'Done', category: StateCategory.Done },
]
const ISSUE = 'f2b6c1d0-3a4e-4b5c-8d9e-0a1b2c3d4e5f'

const issue = (change: Partial<ExternalIssue> = {}): ExternalIssue => ({
  id: ISSUE,
  key: 'ENG-12',
  title: 'Mirror the team',
  category: StateCategory.Started,
  state: STATES[2]!.id,
  priority: Priority.High,
  assignee: 'Dana Okafor',
  createdAt: 500,
  ...change,
})

function linked() {
  const team = new TeamDoc(engine.create())
  linkLinear(team, { key: 'ENG', name: 'Engineering', states: STATES })
  return team
}

describe('a Linear-backed team', () => {
  it('takes the workflow of Linear, and says that Linear backs it', () => {
    const team = linked()
    expect(team.team().backing).toBe(Backing.Linear)
    expect(team.team().key).toBe('ENG')
    expect(team.team().workflow.map(s => s.name)).toEqual(['Triage', 'Todo', 'In Progress', 'Done'])
  })

  it('a new team is backed by Kiln', () => {
    const team = new TeamDoc(engine.create())
    team.createTeam({ name: 'Kiln' }, joe)
    expect(team.team().backing).toBe(Backing.Kiln)
  })

  it('a person cannot write the backing of a team', () => {
    const team = new TeamDoc(engine.create())
    const update = (() => {
      const other = engine.create()
      other.map('team').set('backing', 'kiln')
      return other.encodeUpdate()
    })()
    const problems = checkUpdate(team.doc, update, joe.actor)
    expect(problems.map(p => p.problem)).toEqual([DocProblem.ServerOnly])
  })

  it('mirrors a Linear issue with its key and state, and each later move', () => {
    const team = linked()
    mirrorIssue(team, issue(), linear)
    const read = team.issue(ISSUE)!
    expect(read.key).toBe('ENG-12')
    expect(read.state).toBe(STATES[2]!.id)
    expect(read.priority).toBe(Priority.High)
    // The estimate of Linear is in points, so Kiln does not mirror it (D3).
    expect(read.estimate).toEqual({ min: null, median: null, max: null })
    expect(read.assignee).toBe('Dana Okafor')
    expect(read.createdAt).toBe(500)
    expect(team.history(ISSUE)).toEqual([])
    mirrorIssue(team, issue({ state: STATES[3]!.id, category: StateCategory.Done }), linear)
    expect(team.history(ISSUE).map(c => [c.from, c.to, c.actor.kind])).toEqual([
      [STATES[2]!.id, STATES[3]!.id, ActorKind.Linear],
    ])
  })

  it('deletes an issue that Linear removed, as Linear', () => {
    const team = linked()
    mirrorIssue(team, issue(), linear)
    team.deleteIssue(ISSUE, linear)
    expect(team.issue(ISSUE)).toBeNull()
  })

  it('mirrors each field that changed, also a new identifier of a moved issue', () => {
    const team = linked()
    mirrorIssue(team, issue({ assignee: null }), linear)
    expect(team.issue(ISSUE)).toMatchObject({ assignee: null, createdAt: 500 })

    const change = { key: 'OPS-3', title: 'New', priority: Priority.Low, assignee: 'Bo' }
    mirrorIssue(team, issue(change), linear)
    expect(team.issue(ISSUE)).toMatchObject({ ...change, state: STATES[2]!.id })
    expect(team.history(ISSUE)).toHaveLength(0)
  })

  it('puts an issue in the first state of its category, else in the first state', () => {
    const team = linked()
    mirrorIssue(team, issue({ state: 'gone', category: StateCategory.Todo }), linear)
    expect(team.issue(ISSUE)?.state).toBe(STATES[1]!.id)
    mirrorIssue(team, issue({ state: null, category: StateCategory.Live }), linear)
    expect(team.issue(ISSUE)?.state).toBe(STATES[0]!.id)
  })

  it('writes nothing when Linear sends the same issue again', () => {
    const team = linked()
    mirrorIssue(team, issue(), linear)
    const before = team.doc.encodeStateVector()
    mirrorIssue(team, issue(), linearAuthor(3000))
    expect(team.doc.encodeStateVector()).toEqual(before)
  })

  it('refuses each write of a person, with the words of the backing', () => {
    const team = linked()
    mirrorIssue(team, issue(), linear)
    const refusal = (() => {
      try {
        team.set(ISSUE, 'title', 'An edit offline', joe)
      } catch (error) {
        return error
      }
    })()
    expect(refusal).toBeInstanceOf(DocRefused)
    expect((refusal as DocRefused).problems[0]!.problem).toBe(DocProblem.LinearBacked)
    expect(DocProblem.LinearBacked.word).toBe(
      'Linear backs this team. Kiln sends each edit to Linear, so this team needs the network.',
    )
  })

  it('takes the estimate in days of a person: it stays in Kiln, because Linear keeps points (D3)', () => {
    const team = linked()
    mirrorIssue(team, issue(), linear)

    team.set(ISSUE, 'time', { min: 1, median: 2, max: 4 }, joe)
    mirrorIssue(team, issue({ title: 'Mirror the team again' }), linear)

    expect(team.issue(ISSUE)!.estimate).toEqual({ min: 1, median: 2, max: 4 })
    expect(() => team.set(ISSUE, 'priority', 'low', joe)).toThrow(DocRefused)
  })

  it('the server refuses an update of a person to the team document', () => {
    const team = linked()
    const peer = engine.load(team.doc.snapshot())
    const before = peer.encodeStateVector()
    peer.map('views').set('5d6c7b8a-9e0f-4a1b-8c2d-3e4f5a6b7c8d', null)
    peer.map('issues').set(`${ISSUE}/title`, 'Offline')
    const problems = checkUpdate(team.doc, peer.encodeUpdate(before), joe.actor)
    expect(problems.map(p => p.problem)).toContain(DocProblem.LinearBacked)
  })
})

describe('an import from another tracker', () => {
  function kilnTeam() {
    const team = new TeamDoc(engine.create())
    team.createTeam({ name: 'Kiln' }, joe)
    return team
  }

  it('writes each issue in the first state of its category, with the source in import', async () => {
    const team = kilnTeam()
    const report = await importIssues(team, 'jira', [
      issue({
        id: '',
        key: 'PROJ-7',
        category: StateCategory.Started,
        state: null,
      }),
    ])
    expect(report.created).toEqual(['PROJ-7'])
    const [read] = team.issues().issues
    expect(read!.state).toBe('started')
    expect(read!.import).toBe('jira:PROJ-7')
    expect(read!.key).toBeNull()
    expect(read!.createdBy).toBe('kiln')
    expect(report.ids.get('PROJ-7')).toBe(read!.id)
  })

  it('a second import changes the same issues and makes no copy', async () => {
    const team = kilnTeam()
    const item = issue({ id: '', key: 'PROJ-7', state: null })
    await importIssues(team, 'jira', [item])
    expect(await importIssues(team, 'jira', [item])).toMatchObject({
      created: [],
      changed: [],
      same: ['PROJ-7'],
    })
    const report = await importIssues(team, 'jira', [{ ...item, title: 'A new title' }])
    expect(report.created).toEqual([])
    expect(report.changed).toEqual(['PROJ-7'])
    expect(team.issues().issues.map(i => i.title)).toEqual(['A new title'])
  })
})

describe('the old keys of an import', () => {
  it('the server adds a key of Jira or Linear, and the form owner/repo#n of GitHub Issues', () => {
    const team = new TeamDoc(engine.create())
    team.addAlias('PROJ-7', ISSUE)
    team.addAlias('joegaudet/kiln#12', ISSUE)
    expect(team.aliases().get(ISSUE)).toEqual(['PROJ-7', 'joegaudet/kiln#12'])
    expect(() => team.addAlias('not a key', ISSUE)).toThrow(DocRefused)
  })
})
