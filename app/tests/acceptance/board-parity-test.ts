import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import { GridHarness } from '@ember-lattice/test-support'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import {
  CoderInsightsHarness,
  ConversationHarness,
  PrFrameHarness,
  ShellHarness,
  SidebarHarness,
  StackPageHarness,
  StickInspectorHarness,
  TreeHarness,
} from '@kiln/test-support'
import type HostService from 'kiln/services/host'
import { siteDemo } from 'kiln/stories/seed'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { atWidth, resetWidth } from 'kiln/tests/helpers/kiln'
import { value } from 'kiln/tests/helpers/value'

const hostOf = (owner: Owner) => owner.lookup('service:host') as HostService

const PR_229 = '/pr/joegaudet/ember-lattice/229/conversation'

// TP-10 of the three-pane plan: each screen of the demo as its board draws it.
module('Acceptance | the screens of the demo match their boards (TP-10)', function (hooks) {
  setupApplicationTest(hooks)

  hooks.beforeEach(async function () {
    await hostOf(this.owner).startDemo(siteDemo())
  })
  hooks.afterEach(() => resetWidth())

  // Board Sidebar: the avatar has the initials of the name of the account.
  test('the foot of the sidebar shows the initials of the name of the account', async function () {
    await visit('/')

    await new SidebarHarness(ember()).foot.should.match(/^JG joegaudet Updated 9:02 AM$/)
    await a11yAuditChecked()
  })

  // Only board Main draws the inspector button.
  test('only the PR page has the inspector button, and a hidden inspector shows on the next screen', async function () {
    const shell = new ShellHarness(ember())
    for (const route of [
      '/',
      '/issues',
      '/operate',
      '/stick/joegaudet/ember-lattice/2026-12-04-template-configuration',
    ]) {
      await visit(route)
      await shell.inspectorPressed.should.equal(null)
    }

    await visit(PR_229)
    await shell.inspectorPressed.should.equal('true')
    await shell.toggleInspector()
    await shell.inspectorShown.should.equal(false)

    await visit('/operate')
    await shell.inspectorShown.should.equal(true)
    await a11yAuditChecked()
  })

  // The app polish: the row that the Merge button of the panel names has the soft accent.
  test('Stacks selects the pull request to merge at the start, then the last one that the user opened', async function () {
    await visit('/')
    const tree = new TreeHarness(ember())

    await tree.selectedRow.should.match(/^Add the virtual package #224/)
    await tree.rows.should.contain('Lattice plan ember-lattice, stack #12 into main')

    await visit('/pr/joegaudet/ember-lattice/229/conversation')
    await visit('/')
    await tree.selectedRow.should.match(/^Measure rows with ResizeObserver #229/)
    await a11yAuditChecked()
  })

  // Finding 3 of the app polish: a status has the width of its longest word, and the title the rest.
  test('at 1440 px the status columns of the Tree take only what they need, and each title fits', async function () {
    await visit('/')
    await atWidth(1440)
    const grid = GridHarness.named(ember(), 'Created pull requests', [], 'treegrid')
    const widths = async () =>
      Promise.all(
        ['Pull request', 'Review', 'Checks', 'Restack'].map(name => grid.header(name).width()),
      )

    const tree = new TreeHarness(ember())
    await value(async () => (await widths()).slice(1)).should.eql([158, 120, 128])
    // The pull request takes the room that is left: the width of the Tree less the three columns
    // of the signals, and less the scrollbar of the grid (15 px in headless Chrome, 0 on a Mac).
    const rest = async () => Math.abs((await tree.width()) - 406 - (await widths())[0]!)
    await value(rest).should.be.below(16)
    await tree.overflowingRows.should.eql([])
    await a11yAuditChecked()
  })

  // Finding 9 of the app polish: at 1440 px the Polish tab dropped to a second row, and the four
  // cards of a stack broke three and one.
  test('the tabs of a pull request are one row, and the selected tab is in view', async function () {
    const frame = new PrFrameHarness(ember())
    for (const width of [1440, 1100, 390])
      for (const tab of ['conversation', 'polish']) {
        await visit(`/pr/joegaudet/harnessed/144/${tab}`)
        await atWidth(width)
        await visit(`/pr/joegaudet/harnessed/144/${tab === 'polish' ? 'commits' : 'polish'}`)
        await visit(`/pr/joegaudet/harnessed/144/${tab}`)
        await value(() => frame.tabRow()).should.eql({ rows: 1, selectedShown: true })
      }
  })

  test('at 1440 px the four cards of a stack go two by two, and on a phone one by one', async function () {
    await visit('/stack/joegaudet/harnessed/5')
    await atWidth(1440)
    const page = new StackPageHarness(ember())

    await value(() => page.tileRows()).should.eql([2, 2])
    await atWidth(390)
    await value(() => page.tileRows()).should.eql([1, 1, 1, 1])
  })

  // Board Main: four pills, and the failed check in the timeline.
  test('the PR page of #229 has the four pills of the board and its failed check in the timeline', async function () {
    await visit(PR_229)
    const frame = new PrFrameHarness(ember())

    await frame.signals.should.eql(['Review required', 'Checks fail', 'Up to date', 'Ready'])
    await new ConversationHarness(ember()).timeline.should.eql([
      'joegaudet pushed 2290000 Measure rows with ResizeObserver',
      '✕ test (chrome) failed on 2290000',
    ])
    await frame.tabs.should.contain('Conversation 1')
    await a11yAuditChecked()
  })

  // Board Stick: WI-7 is selected at the start.
  test('the story stick opens with the next bar to do selected', async function () {
    await visit('/stick/joegaudet/ember-lattice/2026-12-04-template-configuration')

    await new StickInspectorHarness(ember()).place.should.equal('WI-7 · Data and UI')
    await a11yAuditChecked()
  })

  // The ladders boards in three panes: the side column goes to the inspector.
  test('the stack page has its plan in the inspector', async function () {
    await visit('/stack/joegaudet/harnessed/5')
    const shell = new ShellHarness(ember())

    await shell.inspectorLabel.should.equal('Plan')
    await shell.toolbar.should.match(/^Stacks \/ joegaudet\/harnessed \/ Stack #5/)
    await new StackPageHarness(ember()).coverage.should.equal('7 of 9 covered')
    await a11yAuditChecked()
  })

  test('Insights has the crumbs in the toolbar and the steps of a fix in the inspector', async function () {
    await visit('/repo/joegaudet/harnessed/insights')
    const shell = new ShellHarness(ember())

    await shell.toolbar.should.equal('joegaudet/harnessed / Insights')
    await shell.inspectorLabel.should.equal('How a group becomes a fix')
    await new CoderInsightsHarness(ember()).steps.should.have.length(4)
    await a11yAuditChecked()
  })
})
