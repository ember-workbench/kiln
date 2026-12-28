// The board, the table, the sheet and the saved views of the issues (Kiln Tracker WI-20, FR-21),
// on the team HAR of the design data set.
import { describe, expect, it } from 'vitest'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import {
  ActorKind,
  bulkSet,
  checkChange,
  DocProblem,
  DocRefused,
  filterRows,
  groupKeys,
  IssueColumn,
  IssueDimension,
  issueRows,
  issueTree,
  NONE,
  NO_FILTERS,
  Priority,
  savedViews,
  valueOf,
  ViewLayout,
  type Author,
  type SavedViewInput,
} from '@kiln/tracker-docs'
import { DOKAFOR, HAR_NOW, harId, harTeam, ME } from '@kiln/tracker-docs/testing'

const engine = yjsEngine({ now: () => 0 })
const har = () => harTeam(engine)
const person = (id: string): Author => ({ actor: { kind: ActorKind.Person, id }, at: HAR_NOW })
const BOARD = [67, 63, 60, 61, 62, 64, 65, 59, 55].map(harId)
const boardRows = (doc = har()) => issueRows(doc).filter(row => BOARD.includes(row.id))

const VIEW: SavedViewInput = {
  name: 'My review queue',
  owner: ME,
  layout: ViewLayout.Board,
  group: IssueDimension.State,
  swimlanes: IssueDimension.Assignee,
  columns: [IssueColumn.Estimate, IssueColumn.Cycle],
  filters: { ...NO_FILTERS, priority: ['high'] },
}

describe('the dimensions of a group or a swimlane (WI-20)', () => {
  it('gives the value of a row for each dimension, and NONE for an empty value', () => {
    const rows = boardRows()
    const har62 = rows.find(row => row.id === harId(62))!
    const har67 = rows.find(row => row.id === harId(67))!
    expect(valueOf(har62, IssueDimension.State)).toBe('review')
    expect(valueOf(har62, IssueDimension.Assignee)).toBe('agent-a')
    expect(valueOf(har62, IssueDimension.Priority)).toBe('high')
    expect(valueOf(har62, IssueDimension.Project)).toBe('Playwright driver')
    expect(valueOf(har67, IssueDimension.Assignee)).toBe(NONE)
    expect(valueOf(har67, IssueDimension.Cycle)).toBe(NONE)
  })

  it('gives each key that a row has, so the board drops no issue, with NONE last', () => {
    const rows = boardRows()
    expect(groupKeys(rows, IssueDimension.Assignee)).toEqual(['agent-a', 'dokafor', NONE])
    expect(groupKeys(rows, IssueDimension.Priority)).toEqual(['urgent', 'high', 'medium'])
    expect(groupKeys(rows, IssueDimension.Cycle)).toEqual(['Cycle 3', 'Cycle 4', NONE])
  })
})

describe('the filters of a view (WI-20)', () => {
  it('keeps each row with a value in each filter, and an empty filter keeps all', () => {
    const rows = boardRows()
    expect(filterRows(rows, NO_FILTERS)).toHaveLength(9)
    const mine = filterRows(rows, { ...NO_FILTERS, assignee: [DOKAFOR], priority: ['high'] })
    expect(mine.map(row => row.key)).toEqual(['HAR-63', 'HAR-60', 'HAR-59', 'HAR-55'])
    const nobody = filterRows(rows, { ...NO_FILTERS, assignee: [NONE] })
    expect(nobody.map(row => row.key)).toEqual(['HAR-67', 'HAR-64', 'HAR-65'])
  })
})

describe('the tree of the table: sub-issues under their parent (WI-20)', () => {
  it('puts each sub-issue under its parent, in the order of the rows', () => {
    const doc = har()
    doc.set(harId(63), 'parent', harId(62), person(ME))
    doc.set(harId(64), 'parent', harId(62), person(ME))
    const tree = issueTree(boardRows(doc))
    expect(tree.map(row => row.key)).toEqual([
      'HAR-67',
      'HAR-60',
      'HAR-61',
      'HAR-62',
      'HAR-65',
      'HAR-59',
      'HAR-55',
    ])
    expect(tree[3]!.children.map(row => row.key)).toEqual(['HAR-63', 'HAR-64'])
    expect(tree[0]!.children).toEqual([])
  })

  it('makes a root of a sub-issue whose parent is not in the rows', () => {
    const doc = har()
    doc.set(harId(63), 'parent', harId(62), person(ME))
    const rows = boardRows(doc).filter(row => row.id !== harId(62))
    expect(issueTree(rows).map(row => row.key)).toContain('HAR-63')
  })

  it('breaks a loop of parents that two peers made offline, so no row is lost', () => {
    const doc = har()
    doc.set(harId(63), 'parent', harId(64), person(ME))
    doc.set(harId(64), 'parent', harId(63), person(DOKAFOR))
    const tree = issueTree(boardRows(doc))
    const keys = (rows: typeof tree): string[] =>
      rows.flatMap(row => [row.key ?? '', ...keys(row.children)])
    expect(keys(tree).sort()).toEqual(
      boardRows(doc)
        .map(row => row.key ?? '')
        .sort(),
    )
  })
})

describe('the saved views (WI-20)', () => {
  it('keeps a view of a person for that person, and a view of the team for each member', () => {
    const doc = har()
    const mine = doc.saveView(VIEW, person(ME))
    const team = doc.saveView(
      { ...VIEW, name: 'The board by assignee', owner: null },
      person(DOKAFOR),
    )

    expect(savedViews(doc, ME).map(view => view.name)).toEqual([
      'My review queue',
      'The board by assignee',
    ])
    expect(savedViews(doc, DOKAFOR).map(view => view.id)).toEqual([team])
    expect(savedViews(doc, ME)[0]).toMatchObject({
      id: mine,
      owner: ME,
      layout: ViewLayout.Board,
      group: IssueDimension.State,
      swimlanes: IssueDimension.Assignee,
      columns: [IssueColumn.Estimate, IssueColumn.Cycle],
      filters: { ...NO_FILTERS, priority: ['high'] },
      by: ME,
    })
  })

  it('refuses a view in the name of another person, and the change or the delete of it', () => {
    const doc = har()
    expect(() => doc.saveView(VIEW, person(DOKAFOR))).toThrow(DocRefused)
    const id = doc.saveView(VIEW, person(ME))
    expect(() => doc.saveView({ ...VIEW, id, owner: null }, person(DOKAFOR))).toThrow(DocRefused)
    expect(() => doc.deleteView(id, person(DOKAFOR))).toThrow(DocRefused)
    doc.deleteView(id, person(ME))
    expect(savedViews(doc, ME)).toEqual([])
  })

  it('lets each member change or delete a view of the team', () => {
    const doc = har()
    const id = doc.saveView({ ...VIEW, owner: null }, person(ME))
    doc.saveView({ ...VIEW, id, owner: null, name: 'The board' }, person(DOKAFOR))
    expect(savedViews(doc, ME).map(view => view.name)).toEqual(['The board'])
    doc.deleteView(id, person(DOKAFOR))
    expect(savedViews(doc, ME)).toEqual([])
  })

  it('refuses a view that Kiln cannot read, and the check of the server says the same', () => {
    const view = () => undefined
    const actor = { kind: ActorKind.Person, id: ME }
    const good = { ...wire(), owner: ME, by: ME }
    const id = harId(900)
    expect(
      checkChange({ map: 'views', key: id, before: undefined, after: good }, view, actor),
    ).toBe(null)
    for (const bad of [
      { ...good, layout: 'kanban' },
      { ...good, swimlanes: 'state' },
      { ...good, columns: ['secret'] },
      { ...good, name: '' },
      { ...good, name: 'x'.repeat(81) },
    ])
      expect(
        checkChange({ map: 'views', key: id, before: undefined, after: bad }, view, actor),
      ).toBe(DocProblem.BadValue)
    expect(
      checkChange({ map: 'views', key: 'mine', before: undefined, after: good }, view, actor),
    ).toBe(DocProblem.NotAnId)
    expect(
      checkChange(
        { map: 'views', key: id, before: undefined, after: { ...good, by: 'x' } },
        view,
        actor,
      ),
    ).toBe(DocProblem.NotYou)
  })
})

describe('the bulk edit of the sheet (WI-20)', () => {
  it('sets one field of many issues, and says which ones the document refused', () => {
    const doc = har()
    const report = bulkSet(
      doc,
      [harId(64), harId(65), harId(67)],
      { field: 'state', value: 'live' },
      person(ME),
    )
    expect(report.changed).toEqual([])
    // GitHub and Benchdog give the state Live, not a person.
    expect(report.refused).toEqual(
      [64, 65, 67].map(n => ({ id: harId(n), problem: DocProblem.ReleaseStage })),
    )
    expect(doc.issue(harId(64))!.state).toBe('todo')

    const started = bulkSet(
      doc,
      [harId(64), harId(65), harId(67)],
      { field: 'state', value: 'started' },
      person(ME),
    )
    expect(started).toEqual({ changed: [harId(64), harId(65), harId(67)], refused: [] })
  })

  it('writes no change of state for an issue that is in that state already', () => {
    const doc = har()
    const before = doc.history(harId(63)).length
    const report = bulkSet(
      doc,
      [harId(63), harId(64)],
      { field: 'state', value: 'started' },
      person(ME),
    )
    expect(report).toEqual({ changed: [harId(64)], refused: [] })
    expect(doc.history(harId(63))).toHaveLength(before)
  })

  it('sets the priority and the assignee, and a person cannot move issues to Live', () => {
    const doc = har()
    bulkSet(
      doc,
      [harId(64), harId(65)],
      { field: 'priority', value: Priority.Low.value },
      person(ME),
    )
    bulkSet(doc, [harId(64), harId(65)], { field: 'assignee', value: DOKAFOR }, person(ME))
    expect(
      [doc.issue(harId(64)), doc.issue(harId(65))].map(i => [i!.priority, i!.assignee]),
    ).toEqual([
      [Priority.Low, DOKAFOR],
      [Priority.Low, DOKAFOR],
    ])
    const live = bulkSet(doc, [harId(64)], { field: 'state', value: 'live' }, person(ME))
    expect(live).toEqual({
      changed: [],
      refused: [{ id: harId(64), problem: DocProblem.ReleaseStage }],
    })
  })
})

/** The wire value of VIEW, as a peer writes it. */
function wire() {
  return {
    name: VIEW.name,
    owner: VIEW.owner,
    layout: VIEW.layout.value,
    group: VIEW.group.value,
    swimlanes: VIEW.swimlanes?.value ?? null,
    columns: VIEW.columns.map(column => column.value),
    filters: VIEW.filters,
    by: ME,
    at: HAR_NOW,
  }
}
