// The import of the work items of a plan into the team document (Kiln Tracker FR-14, WI-14).
import { describe, expect, it } from 'vitest'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import {
  ActorKind,
  checkUpdate,
  deleteImport,
  importIds,
  importPlan,
  isId,
  RelationKind,
  TeamDoc,
  type Author,
  workflowWire,
  type PlanImport,
} from '@kiln/tracker-docs'
import { StateCategory } from '@kiln/tracker'

const engine = yjsEngine({ now: () => 0 })
const owner: Author = { actor: { kind: ActorKind.Person, id: 'joe' }, at: 1000, origin: 'joe' }
const later: Author = { ...owner, at: 5000 }

const PLAN = 'joegaudet/kiln/prd/2026-12-06-kiln-tracker'

/**
 * Three work items of the tracker PRD: WI-8 and WI-12 block WI-14. The plan has changes to work
 * items by ID. Null takes the work item out of the plan.
 */
function plan(changes: Record<string, Partial<PlanImport['items'][number]> | null> = {}) {
  const items: PlanImport['items'] = [
    {
      id: 'WI-8',
      title: 'The story stick',
      team: 'Kiln',
      estimate: { min: 3, median: 5, max: 8 },
      blockers: ['WI-2'],
    },
    {
      id: 'WI-12',
      title: 'The server of the rooms',
      team: 'Kiln',
      estimate: { min: 5, median: 8, max: 13 },
      blockers: [],
    },
    {
      id: 'WI-14',
      title: 'Import a PRD',
      team: 'Kiln',
      estimate: { min: 3, median: 5, max: 8 },
      blockers: ['WI-8', 'WI-12'],
    },
  ]
  return {
    id: PLAN,
    title: 'Kiln Tracker',
    items: items.flatMap(item => {
      const change = changes[item.id]
      return change === null ? [] : [{ ...item, ...change }]
    }),
  }
}

function team(): TeamDoc {
  const doc = new TeamDoc(engine.create())
  doc.createTeam({ name: 'Kiln' }, owner)
  return doc
}

describe('importIds', () => {
  it('gives the same UUID for the same work item of the same plan, on each peer', async () => {
    const a = await importIds(PLAN, ['WI-8', 'WI-14'])
    const b = await importIds(PLAN, ['WI-14'])
    expect(isId(a.get('WI-14')!)).toBe(true)
    expect(a.get('WI-14')).toBe(b.get('WI-14'))
    expect(a.get('WI-8')).not.toBe(a.get('WI-14'))
    const other = await importIds('joegaudet/kiln/prd/other', ['WI-14'])
    expect(other.get('WI-14')).not.toBe(a.get('WI-14'))
  })
})

describe('importPlan', () => {
  it('writes one issue for each work item, with its estimate, team, plan and import ID', async () => {
    const doc = team()
    const report = await importPlan(doc, plan(), owner)
    expect(report.created).toEqual(['WI-8', 'WI-12', 'WI-14'])
    const ids = await importIds(PLAN, ['WI-14'])
    const issue = doc.issue(ids.get('WI-14')!)!
    expect(issue).toMatchObject({
      title: 'Import a PRD',
      estimate: { min: 3, median: 5, max: 8 },
      labels: ['Kiln'],
      project: 'Kiln Tracker',
      import: `${PLAN}#WI-14`,
      state: 'backlog',
      createdBy: 'joe',
    })
  })

  it('makes each data-depends a blocks relation from the blocker to the work item', async () => {
    const doc = team()
    await importPlan(doc, plan(), owner)
    const ids = await importIds(PLAN, ['WI-8', 'WI-12', 'WI-14'])
    const blocks = doc
      .relations()
      .filter(r => r.kind === RelationKind.Blocks)
      .map(r => `${r.from}>${r.to}`)
      .sort()
    expect(blocks).toEqual(
      [`${ids.get('WI-8')}>${ids.get('WI-14')}`, `${ids.get('WI-12')}>${ids.get('WI-14')}`].sort(),
    )
  })

  it('leaves out a blocker that is not in the plan', async () => {
    const doc = team()
    const report = await importPlan(doc, plan(), owner)
    expect(report.blockers).toBe(2)
    expect(report.outside).toEqual(['WI-2'])
  })

  it('puts a work item in Triage when its estimate is not full, and takes any time in days', async () => {
    const doc = team()
    await importPlan(
      doc,
      plan({
        'WI-8': { estimate: null },
        'WI-12': { estimate: { min: 0.5, median: 1.5, max: 4 } },
      }),
      owner,
    )
    const ids = await importIds(PLAN, ['WI-8', 'WI-12'])
    expect(doc.issue(ids.get('WI-8')!)!.state).toBe('triage')
    expect(doc.issue(ids.get('WI-12')!)!.state).toBe('backlog')
  })

  it('puts a new issue in the first Backlog state of the workflow of the team', async () => {
    const doc = team()
    doc.doc.map('team').set(
      'workflow',
      workflowWire([
        { id: 'inbox', name: 'Inbox', category: StateCategory.Triage },
        { id: 'ready', name: 'Ready', category: StateCategory.Backlog },
        { id: 'doing', name: 'Doing', category: StateCategory.Started },
      ]),
    )
    await importPlan(doc, plan({ 'WI-8': { estimate: null } }), owner)
    const ids = await importIds(PLAN, ['WI-8', 'WI-12'])
    expect(doc.issue(ids.get('WI-12')!)!.state).toBe('ready')
    expect(doc.issue(ids.get('WI-8')!)!.state).toBe('inbox')
  })

  it('takes the first state of a workflow with no Triage and no Backlog', async () => {
    const doc = new TeamDoc(engine.create())
    doc.createTeam({ name: 'Kiln' }, owner)
    const next = [{ id: 'next', name: 'Next', category: StateCategory.Todo }]
    doc.setTeam('workflow', workflowWire(next))

    await importPlan(doc, plan({ 'WI-8': { team: null } }), owner)

    const { issues } = doc.issues()
    expect(issues.map(issue => issue.state)).toEqual(['next', 'next', 'next'])
    expect(issues.map(issue => issue.labels)).toEqual([[], ['Kiln'], ['Kiln']])
  })

  it('gives the import ID to an issue of the same work item that has none', async () => {
    const doc = new TeamDoc(engine.create())
    doc.createTeam({ name: 'Kiln' }, owner)
    const id = (await importIds(PLAN, ['WI-12'])).get('WI-12')!
    doc.createIssue({ id, title: 'The server of the rooms' }, owner)

    const report = await importPlan(doc, plan(), owner)

    expect(report).toMatchObject({ created: ['WI-8', 'WI-14'], changed: ['WI-12'], same: [] })
    expect(doc.issue(id)).toMatchObject({
      import: `${PLAN}#WI-12`,
      estimate: { min: 5, median: 8, max: 13 },
      project: null,
    })
  })

  it('names an outside blocker one time, and keeps the relations of another kind', async () => {
    const doc = new TeamDoc(engine.create())
    doc.createTeam({ name: 'Kiln' }, owner)
    const ids = await importIds(PLAN, ['WI-8', 'WI-12'])
    await importPlan(doc, plan(), owner)
    doc.relate(ids.get('WI-8')!, RelationKind.Duplicate, ids.get('WI-12')!, owner)

    const again = plan({ 'WI-12': { blockers: ['WI-2', 'WI-2'] } })
    const report = await importPlan(doc, again, later)

    expect(report).toMatchObject({ outside: ['WI-2'], blockers: 2 })
    expect(
      doc
        .relations()
        .map(r => r.kind.value)
        .sort(),
    ).toEqual(['blocks', 'blocks', 'duplicate'])
  })

  it('changes the issues that exist on a second import, and makes no copy', async () => {
    const doc = team()
    await importPlan(doc, plan(), owner)
    const ids = await importIds(PLAN, ['WI-14'])
    const id = ids.get('WI-14')!
    doc.move(id, 'started', owner)
    const rank = doc.issue(id)!.rank

    const report = await importPlan(
      doc,
      plan({
        'WI-14': { title: 'Import a PRD into Kiln', estimate: { min: 5, median: 8, max: 13 } },
      }),
      later,
    )
    expect(report).toMatchObject({ created: [], changed: ['WI-14'], same: ['WI-8', 'WI-12'] })
    expect(doc.issues().issues).toHaveLength(3)
    expect(doc.issue(id)).toMatchObject({
      title: 'Import a PRD into Kiln',
      estimate: { min: 5, median: 8, max: 13 },
      // A second import keeps the state, the place and the creation of the issue.
      state: 'started',
      rank,
      createdAt: 1000,
    })
  })

  it('writes nothing on a second import of the same plan', async () => {
    const doc = team()
    await importPlan(doc, plan(), owner)
    const before = doc.doc.encodeStateVector()
    await importPlan(doc, plan(), later)
    expect(doc.doc.encodeStateVector()).toEqual(before)
  })

  it('makes no copy when two peers import the same plan before they sync', async () => {
    const a = team()
    const b = new TeamDoc(engine.load(a.doc.snapshot()))
    await importPlan(a, plan(), owner)
    await importPlan(b, plan(), later)
    a.doc.applyUpdate(b.doc.encodeUpdate(a.doc.encodeStateVector()))
    expect(a.issues().issues).toHaveLength(3)
  })

  it('removes a blocker that the plan took away, and names the work items that are gone', async () => {
    const doc = team()
    await importPlan(doc, plan(), owner)
    const report = await importPlan(
      doc,
      plan({ 'WI-14': { blockers: ['WI-8'] }, 'WI-12': null }),
      later,
    )
    expect(report.gone).toEqual(['WI-12'])
    expect(doc.relations().filter(r => r.kind === RelationKind.Blocks)).toHaveLength(1)
    // The issue of a work item that is gone stays in the team.
    expect(doc.issues().issues).toHaveLength(3)
  })

  it('does not change the issues of another import', async () => {
    const doc = team()
    await importPlan(doc, plan(), owner)
    await importPlan(doc, { ...plan(), id: 'joegaudet/kiln/prd/other' }, owner)
    expect(doc.issues().issues).toHaveLength(6)
    expect((await importPlan(doc, plan(), later)).same).toEqual(['WI-8', 'WI-12', 'WI-14'])
  })
})

describe('the check of the server', () => {
  it('takes the update of an import', async () => {
    const stored = team()
    const client = new TeamDoc(engine.load(stored.doc.snapshot()))
    const before = client.doc.encodeStateVector()
    await importPlan(client, plan(), owner)
    expect(checkUpdate(stored.doc, client.doc.encodeUpdate(before), owner.actor)).toEqual([])
  })

  // A known limit: the IDs are the same, so no copy merges in. But the creation of an issue does
  // not change, so the server refuses the update of the peer whose time of creation loses.
  it('refuses the times of creation of a second peer that imported the same plan offline', async () => {
    const a = team()
    const b = new TeamDoc(engine.load(a.doc.snapshot()))
    await importPlan(a, plan(), owner)
    await importPlan(b, plan(), later)
    // Yjs picks the winner of a conflict by the client ID, so check the update in each direction.
    const refused = [
      ...checkUpdate(a.doc, b.doc.encodeUpdate(a.doc.encodeStateVector()), later.actor),
      ...checkUpdate(b.doc, a.doc.encodeUpdate(b.doc.encodeStateVector()), owner.actor),
    ]
    expect(new Set(refused.map(r => `${r.problem.value} ${r.key.split('/')[1]}`))).toEqual(
      new Set(['created createdAt']),
    )
  })
})

describe('deleteImport', () => {
  it('deletes the issues of an import, but keeps each issue that moved', async () => {
    const doc = team()
    await importPlan(doc, plan(), owner)
    await importPlan(doc, { ...plan(), id: 'joegaudet/kiln/prd/other' }, owner)
    const ids = await importIds(PLAN, ['WI-8', 'WI-12', 'WI-14'])
    doc.move(ids.get('WI-12')!, 'started', owner)

    const result = deleteImport(doc, PLAN, later)
    expect(result).toEqual({ deleted: ['WI-8', 'WI-14'], kept: ['WI-12'] })
    const left = doc.issues().issues.filter(i => i.import?.startsWith(`${PLAN}#`))
    expect(left.map(i => i.id)).toEqual([ids.get('WI-12')])
    // The relations of a deleted issue go with it.
    expect(doc.relations().filter(r => r.kind === RelationKind.Blocks)).toHaveLength(2)
    expect(doc.issues().dropped).toBe(0)
  })

  // After the first sync, each issue has a key from the server. Only the server writes a key.
  it('deletes the issues that have keys from the server, and keeps each key for a new import', async () => {
    const doc = team()
    await importPlan(doc, plan(), owner)
    const ids = await importIds(PLAN, ['WI-8', 'WI-12', 'WI-14'])
    ;['WI-8', 'WI-12', 'WI-14'].forEach((item, i) => doc.giveKey(ids.get(item)!, `KLN-${i + 1}`))

    const stored = new TeamDoc(engine.load(doc.doc.snapshot()))
    const before = doc.doc.encodeStateVector()
    expect(deleteImport(doc, PLAN, later).deleted).toEqual(['WI-8', 'WI-12', 'WI-14'])
    expect(doc.issues().issues).toEqual([])
    expect(checkUpdate(stored.doc, doc.doc.encodeUpdate(before), later.actor)).toEqual([])

    // A number is never used again: the issue of a new import gets its old key back.
    await importPlan(doc, plan(), later)
    expect(doc.issue(ids.get('WI-14')!)?.key).toBe('KLN-3')
  })
})
