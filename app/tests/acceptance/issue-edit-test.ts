import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { settled, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { BoardHarness, GridHarness } from '@ember-lattice/test-support'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { FakeClock, MemoryTeamSource } from '@kiln/host'
import { ActorKind, NONE, RelationKind, TeamDoc, TeamRole } from '@kiln/tracker-docs'
import { HAR_NOW, harId, harTeam } from '@kiln/tracker-docs/testing'
import { IssuePanelHarness, IssuesHarness } from '@kiln/test-support'
import { atWidth, fakeHost, resetWidth, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const FLAGS = ['tracker.issues', 'tracker.views', 'tracker.planning', 'tracker.parity']

async function openIssue(
  owner: Parameters<typeof startKiln>[0],
  key?: string,
  doc = harTeam(yjsEngine({ now: () => HAR_NOW })),
) {
  const team = new MemoryTeamSource(doc.doc, 'joegaudet')
  const flags = Object.fromEntries(FLAGS.map(flag => [flag, { value: true, variation: 'on' }]))
  const host = fakeHost()
    .serve('GET', '/flags', 200, { generatedAt: '2026-12-07T12:00:00Z', flags })
    .withTeam(team)
  await startKiln(owner, host, new FakeClock(HAR_NOW))
  await visit('/issues')
  const page = new IssuesHarness(ember())
  if (key) await page.open(key)
  const stored = (n: number, name: string) => () =>
    team.handle.map('issues').get(`${harId(n)}/${name}`)
  return { team, page, panel: new IssuePanelHarness(ember()), stored }
}

// Each value of the issue panel is a button. It opens the control of the value, with a check mark
// to save and a cross to reject, as in Jira.
module('Acceptance | Edit an issue in its panel', function (hooks) {
  setupApplicationTest(hooks)

  test('the check mark saves the title, and the focus goes back to the title', async function () {
    const { panel, stored } = await openIssue(this.owner, 'HAR-62')

    await panel.startEdit('Title')
    await panel.editing.should.eql(['Title'])
    await panel.type('Title', 'The driver of Playwright')
    await a11yAuditChecked()
    await panel.confirmEdit('Title')

    await panel.title.should.equal('The driver of Playwright')
    await panel.editing.should.eql([])
    await value(stored(62, 'title')).should.equal('The driver of Playwright')
    await value(() => document.activeElement?.getAttribute('data-field')).should.equal('Title')
    await a11yAuditChecked()
  })

  test('the cross and Escape change nothing, and Enter saves', async function () {
    const { panel, stored } = await openIssue(this.owner, 'HAR-62')

    await panel.startEdit('Title')
    await panel.type('Title', 'Wrong')
    await panel.rejectEdit('Title')
    await panel.title.should.equal('The Playwright driver')

    await panel.startEdit('Title')
    await panel.type('Title', 'Wrong again')
    await panel.press('Title', 'Escape')
    await panel.title.should.equal('The Playwright driver')
    await value(stored(62, 'title')).should.equal('The Playwright driver')
    // The next editor starts with the title of the issue, not with the rejected text.
    await panel.startEdit('Title')
    await panel.press('Title', 'Enter')
    await panel.editing.should.eql([])
    await panel.waits.should.equal('')
  })

  test('a refused value keeps the editor open, and the reason is at the field only', async function () {
    const { page, panel, stored } = await openIssue(this.owner, 'HAR-62')

    await panel.edit('Title', '')

    await panel.error.should.equal('Give the issue a title.')
    await panel.editing.should.eql(['Title'])
    await page.error.should.equal('')
    await value(stored(62, 'title')).should.equal('The Playwright driver')
    await a11yAuditChecked()
  })

  test('the state has each state that a person can choose', async function () {
    const { panel, stored } = await openIssue(this.owner, 'HAR-64')

    await panel.startEdit('State')
    await panel.choices.should.eql([
      'Triage',
      'Backlog',
      'Todo',
      'In progress',
      'In review',
      'Done',
      'Canceled',
    ])
    await panel.type('State', 'In review')
    await panel.confirmEdit('State')

    await panel.fields.should.contain('State: In review')
    await value(stored(64, 'state')).should.equal('review')
    await a11yAuditChecked()
  })

  test('an issue leaves Triage with no estimate: an estimate is optional', async function () {
    const { panel, stored } = await openIssue(this.owner, 'HAR-67')

    await panel.estimate.should.equal('')
    await panel.edit('State', 'Todo')

    await panel.editing.should.eql([])
    await panel.fields.should.contain('State: Todo')
    await value(stored(67, 'state')).should.equal('todo')
  })

  test('the priority, the assignee, the project, the flag and the cycle change in the panel', async function () {
    const { panel, stored } = await openIssue(this.owner, 'HAR-62')

    await panel.edit('Priority', 'Low')
    await panel.edit('Assignee', 'joegaudet')
    await panel.edit('Flag', 'driver.next')
    await panel.edit('Cycle', 'No cycle')
    await panel.edit('Project', 'Reporter')

    await panel.fields.should.contain('Priority: Low')
    await panel.fields.should.contain('Assignee: joegaudet')
    await panel.fields.should.contain('Flag: driver.next')
    await panel.fields.should.contain('Cycle: No cycle')
    await panel.fields.should.contain('Project: Reporter')
    await value(stored(62, 'cycle')).should.equal(null)
    await value(stored(62, 'project')).should.equal('Reporter')
    await a11yAuditChecked()
  })

  test('a person adds and removes a blocker', async function () {
    const { team, panel } = await openIssue(this.owner, 'HAR-62')
    const blocks = (from: number, to: number) => () =>
      team.handle
        .map('relations')
        .get(`${harId(from)}/${RelationKind.Blocks.value}/${harId(to)}`) !== undefined

    await panel.edit('Blocked by', harId(65))
    await value(blocks(65, 62)).should.equal(true)
    await panel.removeRelated('HAR-61')
    await value(blocks(61, 62)).should.equal(false)
    await panel.edit('Blocks', harId(60))
    await value(blocks(62, 60)).should.equal(true)
    await a11yAuditChecked()
  })

  test('one check mark saves the three times', async function () {
    const { panel, stored } = await openIssue(this.owner, 'HAR-67')

    await panel.startEstimate()
    await panel.type('Optimistic', '6h')
    await panel.type('Likely', '2')
    await panel.type('Pessimistic', '1w')
    await a11yAuditChecked()
    await panel.confirmEdit('Estimate')

    await panel.estimate.should.equal('0.25 / 2 / 7')
    await value(stored(67, 'time')).should.eql({ min: 0.25, median: 2, max: 7 })
  })

  test('an estimate is optional: a person removes it, and the issue keeps its state and still moves', async function () {
    const { page, panel, stored } = await openIssue(this.owner, 'HAR-64')
    await page.chooseView('Board')

    await panel.startEstimate()
    for (const time of ['Optimistic', 'Likely', 'Pessimistic'] as const) await panel.type(time, '')
    await panel.confirmEdit('Estimate')

    await panel.error.should.equal('')
    await panel.estimate.should.equal('')
    await value(stored(64, 'time')).should.eql({ min: null, median: null, max: null })
    await value(stored(64, 'state')).should.equal('todo')
    await panel.edit('State', 'In progress')
    await value(stored(64, 'state')).should.equal('started')
    await a11yAuditChecked()
  })

  test('a guest who declines the issue that a peer has open sees the reason', async function () {
    const doc = harTeam(yjsEngine({ now: () => HAR_NOW }))
    doc.setRole('joegaudet', TeamRole.Guest)
    const { page, panel, team, stored } = await openIssue(this.owner, undefined, doc)
    team.handle.awareness.applyRemoteState('peer-1', { user: 'ana', issue: harId(67) })
    await settled()
    await panel.fields.should.contain('State: Triage')

    await panel.decline()

    await page.error.should.equal('A guest of the team reads the issues only.')
    await value(stored(67, 'state')).should.equal('triage')
    await a11yAuditChecked()
  })

  test('the link form shows only after Add a link', async function () {
    const { panel } = await openIssue(this.owner, 'HAR-62')

    await panel.editing.should.eql([])
    await panel.attach('The design', 'http://acme.test')
    await panel.error.should.not.equal('')
    await panel.type('Link URL', 'https://acme.test/design')
    await panel.confirmEdit('Link')

    await panel.attachments.should.contain('The design')
    await panel.editing.should.eql([])
    await a11yAuditChecked()
  })

  test('an open editor does not go to another issue', async function () {
    const { page, panel } = await openIssue(this.owner, 'HAR-62')
    await panel.startEdit('Title')
    await panel.type('Title', 'Half a title')

    await page.open('HAR-63')

    await panel.editing.should.eql([])
    await panel.title.should.equal('The fixtures')
  })
})

module('Acceptance | From Triage to the board', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  test('on a phone, an issue that a person opens comes into view under the list', async function () {
    const { page, panel } = await openIssue(this.owner)
    await atWidth(390)
    await panel.inView.should.be.false()

    await page.open('HAR-60')
    await panel.inView.should.be.true()
  })

  test('the card of the open issue is selected for a screen reader too', async function () {
    const { page } = await openIssue(this.owner, 'HAR-62')
    await page.chooseView('Board')
    await page.selectedKeys.should.eql(['HAR-62'])

    await page.openWithEnter('HAR-63')
    await page.selectedKeys.should.eql(['HAR-63'])
    await a11yAuditChecked()
  })

  test('Accept takes an issue with no estimate to Backlog on the board', async function () {
    const { page, panel } = await openIssue(this.owner)
    await page.chooseView('Board')
    const board = BoardHarness.named(ember(), 'Board of the issues by state')
    await board.lanes.should.eql([
      'backlog',
      'todo',
      'started',
      'review',
      'done',
      'in-release',
      'live',
    ])
    await board.cardsIn('backlog').should.eql([])
    await page.boardNote.should.equal(
      '1 issue waits in triage and is not on the board yet. Open the issue',
    )

    await page.openTriage()
    await panel.key.should.equal('HAR-67')
    await a11yAuditChecked()
    await panel.accept()

    await panel.fields.should.contain('State: Backlog')
    await board.cardsIn('backlog').should.eql([harId(67)])
    await page.boardNote.should.equal('')
    await a11yAuditChecked()
  })
})

// An issue is in a project by name, and a project names its repos (FR-23).
module('Acceptance | The projects of the issues', function (hooks) {
  setupApplicationTest(hooks)

  test('the swimlanes by project show each open project, and a move assigns the issue', async function () {
    const { page, panel, stored } = await openIssue(this.owner)
    await page.chooseView('Board')
    await page.setSwimlanes('Project')

    const board = BoardHarness.named(ember(), 'Board of the issues by state')
    // Reporter has no issue. It has a swimlane, so a person can move the first issue there.
    await board.swimlanes.should.eql(['Playwright driver', 'Reporter', NONE])
    await board.keyboardMove(harId(64), [' ', 'ArrowDown', ' '])

    await board.cardsIn('todo', 'Reporter').should.eql([harId(64)])
    await value(stored(64, 'project')).should.equal('Reporter')
    await value(stored(64, 'state')).should.equal('todo')
    await page.open('HAR-64')
    await panel.fields.should.contain('Project: Reporter')
    await a11yAuditChecked()
  })

  test('the swimlanes by project keep the lanes of a new team with no project', async function () {
    const doc = new TeamDoc(yjsEngine({ now: () => HAR_NOW }).create())
    const me = { actor: { kind: ActorKind.Person, id: 'joegaudet' }, at: HAR_NOW }
    doc.createTeam({ name: 'Kiln' }, me)
    const id = doc.createIssue({ title: 'The first issue' }, me)
    const { page, panel, team } = await openIssue(this.owner, undefined, doc)
    team.setOnline(false)
    await page.chooseView('Board')
    await page.setSwimlanes('Project')

    const board = BoardHarness.named(ember(), 'Board of the issues by state')
    await board.swimlanes.should.eql([NONE])
    await page.openTriage()
    await panel.fields.should.contain('Project: No project Make a project')
    await panel.accept()

    await board.cardsIn('backlog', NONE).should.eql([id])
    await a11yAuditChecked()
    // The other fields have no value to show, so the board has no swimlanes.
    await panel.edit('State', 'Triage')
    await page.setSwimlanes('Assignee')
    await board.lanes.should.contain('backlog')
  })

  test('the panel shows the repos of the project, and the filter keeps one project', async function () {
    const { page, panel } = await openIssue(this.owner, 'HAR-62')

    await panel.fields.should.contain('Project: Playwright driver joegaudet/harnessed')

    await page.setFilter('Project', 'No project')
    const keys = (await page.rows()).map(row => /HAR-\d+/.exec(row)?.[0])
    await value(() => keys).should.eql(['HAR-67', 'HAR-65', 'HAR-59', 'HAR-55'])
    await a11yAuditChecked()
  })

  test('a team with no project has a link to the page that makes one', async function () {
    const { team, page, panel } = await openIssue(this.owner, 'HAR-67')
    const map = team.handle.map('projects')
    for (const [key] of [...map.entries()]) map.delete(key)
    const issues = team.handle.map('issues')
    for (const [key] of [...issues.entries()]) if (key.endsWith('/project')) issues.delete(key)
    await page.open('HAR-67')

    await panel.fields.should.contain('Project: No project Make a project')
  })

  test('New issue takes a project', async function () {
    const { page, panel } = await openIssue(this.owner)

    await page.newIssue('Cache the browsers', 'Reporter')

    await panel.title.should.equal('Cache the browsers')
    await panel.fields.should.contain('Project: Reporter')
  })

  test('the sheet puts many issues in a project', async function () {
    const { page, stored } = await openIssue(this.owner)
    await page.chooseView('Sheet')
    const sheet = GridHarness.named(ember(), 'Sheet of the issues of HAR')
    await sheet.toggleRowSelection(0)
    await sheet.toggleRowSelection(1)

    await page.bulkSet('Project', 'Reporter')

    await page.bulkReport.should.equal('Kiln changed 2 issues.')
    await value(
      () =>
        [60, 61, 62, 63, 64, 65, 66, 67].filter(n => stored(n, 'project')() === 'Reporter').length,
    ).should.equal(2)
    await a11yAuditChecked()
  })
})

module('Acceptance | The filters of the issues', function (hooks) {
  setupApplicationTest(hooks)

  test('Clear filters shows only with a filter, and a view with no match says so', async function () {
    const { page } = await openIssue(this.owner)
    await page.hasClearFilters.should.equal(false)

    await page.setFilter('Assignee', 'dokafor')
    await page.setFilter('Priority', 'Urgent')

    await page.noMatch.should.equal(
      'No issue has these filters Change or clear the filters to see more issues.',
    )
    await a11yAuditChecked()
    await page.clearFilters()

    await page.noMatch.should.equal('')
    await page.hasClearFilters.should.equal(false)
    await page.rows.should.contain(
      '!! High HAR-62 The Playwright driver 5 d 3–13 A Assignee: agent-a',
    )
  })

  test('the form of a new view is in a popover', async function () {
    const { page } = await openIssue(this.owner)
    await page.hasSaveForm.should.equal(false)

    await page.openSaveView()
    await page.hasSaveForm.should.equal(true)
    await settled()
    await a11yAuditChecked()
    await page.saveView('Mine', 'Only me')

    await page.savedView.should.equal('Mine')
    await page.hasSaveForm.should.equal(false)
  })

  test('All issues keeps the board open', async function () {
    const { page } = await openIssue(this.owner)
    await page.chooseView('Board')
    await page.saveView('Mine', 'Only me')

    await page.chooseSavedView('All issues')

    await page.view.should.equal('Board')
  })
})
