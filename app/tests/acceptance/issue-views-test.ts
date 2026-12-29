import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { settled, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { BoardHarness, GridHarness } from '@ember-lattice/test-support'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { FakeClock, MemoryTeamSource } from '@kiln/host'
import { ActorKind, NONE, savedViews, TeamDoc } from '@kiln/tracker-docs'
import { HAR_NOW, harId, harTeam } from '@kiln/tracker-docs/testing'
import { IssuesHarness } from '@kiln/test-support'
import { atWidth, fakeHost, resetWidth, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const engine = yjsEngine({ now: () => HAR_NOW })

const flags = (views: boolean) => ({
  generatedAt: '2026-12-07T12:00:00Z',
  flags: {
    'tracker.issues': { value: true, variation: 'on' },
    'tracker.views': { value: views, variation: views ? 'on' : 'off' },
  },
})

/** The issues of HAR, with the flag tracker.views on or off. */
async function openViews(owner: Parameters<typeof startKiln>[0], views = true) {
  const doc = harTeam(engine)
  // Two sub-issues of HAR-62, for the tree of the table.
  const me = { actor: { kind: ActorKind.Person, id: 'joegaudet' }, at: HAR_NOW }
  doc.set(harId(63), 'parent', harId(62), me)
  doc.set(harId(64), 'parent', harId(62), me)
  const team = new MemoryTeamSource(doc.doc, 'joegaudet')
  const host = fakeHost().serve('GET', '/flags', 200, flags(views)).withTeam(team)
  await startKiln(owner, host, new FakeClock(HAR_NOW))
  await visit('/issues')
  return { team, page: new IssuesHarness(ember()) }
}

const field = (team: MemoryTeamSource, n: number, name: string) => () =>
  team.handle.map('issues').get(`${harId(n)}/${name}`)

// The board, the table, the sheet and the saved views of the issues (Kiln Tracker WI-20, FR-21).
module('Acceptance | Issue views (Kiln Tracker WI-20)', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  test('with the flag tracker.views off, the page has only the list and the board', async function () {
    const { page } = await openViews(this.owner, false)

    await page.viewChoices.should.eql(['List', 'Board'])
    await page.hasViewTools.should.equal(false)
    await a11yAuditChecked()
  })

  test('a drag on the board shows on another client (FR-21)', async function () {
    const { page, team } = await openViews(this.owner)
    // Another client: a second copy of the document that syncs with the first.
    const other = new TeamDoc(engine.load(team.handle.snapshot()))
    await page.chooseView('Board')

    await BoardHarness.named(ember(), 'Board of the issues by state').drag(harId(64), 'review', 0)

    other.doc.applyUpdate(team.handle.encodeUpdate(other.doc.encodeStateVector()))
    await value(() => other.issue(harId(64))?.state).should.equal('review')
    await a11yAuditChecked()
  })

  test('the board has swimlanes, and a move to another swimlane assigns the issue', async function () {
    const { page, team } = await openViews(this.owner)
    await page.chooseView('Board')
    await page.setSwimlanes('Assignee')

    const board = BoardHarness.named(ember(), 'Board of the issues by state')
    await board.swimlanes.should.eql(['agent-a', 'dokafor', NONE])
    await board.swimlaneTitle('dokafor').should.contain('dokafor')
    await board.swimlaneTitle(NONE).should.contain('No assignee')
    await board.cardsIn('todo', NONE).should.eql([harId(64), harId(65)])

    // Pick up HAR-64, move it to In progress, then up into the swimlane of dokafor, and drop it.
    await board.keyboardMove(harId(64), [' ', 'ArrowRight', 'ArrowUp', ' '])

    await page.error.should.equal('')
    await board.cardsIn('started', 'dokafor').should.eql([harId(63), harId(64)])
    await value(field(team, 64, 'assignee')).should.equal('dokafor')
    await value(field(team, 64, 'state')).should.equal('started')

    // One undo takes back the state and the assignee.
    await page.undo()
    await value(field(team, 64, 'assignee')).should.equal(undefined)
    await value(field(team, 64, 'state')).should.equal('todo')
    await a11yAuditChecked()
  })

  test('the table shows the sub-issues as tree rows, and the view picks the columns', async function () {
    const { page } = await openViews(this.owner)
    // The inspector takes a part of the width, and the grid draws only the columns that fit.
    await atWidth(1440)
    await page.chooseView('Table')

    const grid = GridHarness.named(ember(), 'Issues of HAR', [], 'treegrid')
    await grid.rowCount.should.equal(9)
    await grid.cell(3, 'issue').text.should.contain('HAR-62')
    await grid.cell(3, 'issue').isExpanded.should.equal(true)
    await grid.cell(4, 'issue').level.should.equal(2)
    await grid.cell(4, 'issue').text.should.contain('HAR-63')
    await grid.columnIds.should.eql(['issue', 'state', 'priority', 'estimate', 'assignee'])

    await page.toggleColumn('Priority')
    await page.toggleColumn('Cycle')
    await grid.columnIds.should.eql(['issue', 'state', 'estimate', 'assignee', 'cycle'])
    await a11yAuditChecked()
  })

  test('the sheet sets one field of many issues, also of an issue in triage with no estimate', async function () {
    const { page, team } = await openViews(this.owner)
    await page.chooseView('Sheet')

    const sheet = GridHarness.named(ember(), 'Sheet of the issues of HAR')
    await sheet.toggleRowSelection(0)
    await sheet.toggleRowSelection(5)
    await sheet.toggleRowSelection(6)
    await page.selectedCount.should.equal('3 issues selected')

    await page.bulkSet('State', 'In progress')

    await value(field(team, 64, 'state')).should.equal('started')
    await value(field(team, 65, 'state')).should.equal('started')
    await value(field(team, 67, 'state')).should.equal('started')
    await page.bulkReport.should.equal('Kiln changed 3 issues.')

    await page.bulkSet('Priority', 'Low')
    await value(field(team, 67, 'priority')).should.equal('low')
    await page.bulkReport.should.equal('Kiln changed 3 issues.')

    // One undo takes back the whole bulk edit.
    await page.undo()
    await value(field(team, 67, 'priority')).should.equal('urgent')
    await value(field(team, 64, 'priority')).should.equal('medium')
    await a11yAuditChecked()
  })

  test('a person saves a view for themselves or for the team, and opens it again', async function () {
    const { page, team } = await openViews(this.owner)
    await page.chooseView('Board')
    await page.setFilter('Assignee', 'dokafor')
    await page.setSwimlanes('Priority')

    await page.saveView('Work of dokafor', 'Only me')
    await page.saveView('Team board', 'The team')

    await page.savedViews.should.eql(['All issues', 'Team board (team)', 'Work of dokafor'])
    await page.savedView.should.equal('Team board (team)')
    const views = savedViews(new TeamDoc(team.handle), 'joegaudet')
    await value(() => views.map(v => [v.name, v.owner])).should.eql([
      ['Team board', null],
      ['Work of dokafor', 'joegaudet'],
    ])
    await value(() => savedViews(new TeamDoc(team.handle), 'dokafor').length).should.equal(1)

    // "All issues" removes the filters and keeps the layout that the person has open.
    await page.chooseSavedView('All issues')
    await page.view.should.equal('Board')
    await page.chooseView('List')
    await page.rows.should.contain(
      '!! High HAR-62 The Playwright driver 5 d 3–13 A Assignee: agent-a',
    )

    await page.chooseSavedView('Work of dokafor')
    await page.view.should.equal('Board')
    const board = BoardHarness.named(ember(), 'Board of the issues by state')
    await board.swimlanes.should.eql(['high'])
    await board.cardsIn('started', 'high').should.eql([harId(63)])

    await page.deleteView()
    await page.savedViews.should.eql(['All issues', 'Team board (team)'])
    await settled()
    await a11yAuditChecked()
  })

  test('Delete view saves no view, also with a name in the field', async function () {
    const { page } = await openViews(this.owner)
    await page.saveView('Work of dokafor', 'Only me')

    // The name in the form of the save must not make a view.
    await page.typeViewName('Draft')
    await page.deleteView()

    await page.savedViews.should.eql(['All issues'])
  })
})
