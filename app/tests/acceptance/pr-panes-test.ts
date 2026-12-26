import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DialogHarness } from '@ember-joinery/test-support'
import {
  FilesHarness,
  LinksDialogHarness,
  PrFrameHarness,
  ShellHarness,
  SidebarHarness,
} from '@kiln/test-support'
import { atWidth, resetWidth, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const PR = '/pr/joegaudet/ember-lattice'
const TESTS = 'packages/virtual/tests/virtualizer.test.ts'

module('Acceptance | two panes, and a fold keeps the place (FR-25)', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  // Three panes: the sidebar tree is the pane of the stack, so two panes are the sidebar and the
  // pull request. The inspector has no room: link chips take its place.
  test('at 626 CSS px, the sidebar is next to the pull request, and chips take the place of the inspector', async function () {
    await startKiln(this.owner)
    await atWidth(626)
    await visit(`${PR}/226/conversation`)
    const frame = new PrFrameHarness(ember())
    const shell = new ShellHarness(ember())

    await frame.layout.should.equal('panes')
    await shell.sidebarShown.should.be.true()
    await shell.inspectorShown.should.be.false()
    await shell.inspectorPressed.should.equal(null)
    await frame.chips.should.eql(['LAT-42', 'WI-8', 'ADR-0003'])
    await a11yAuditChecked()

    await frame.openChip('WI-8')

    const dialog = new LinksDialogHarness(ember())
    await dialog.title.should.equal('#226 Port the virtualizer test file')
    await a11yAuditChecked(new DialogHarness('links').content!)
  })

  test('at 626 CSS px, Files changed has the file list next to the diff', async function () {
    await startKiln(this.owner)
    await atWidth(626)
    await visit(`${PR}/226/files`)
    const frame = new PrFrameHarness(ember())
    const files = new FilesHarness(ember())

    await files.treeIsMenu.should.equal(false)
    await files.tree.should.have.length(7)
    await files.views.should.eql([])
    await frame.layout.should.equal('panes')
    await a11yAuditChecked()
  })

  // Finding 1 of the app polish: a link to #226 opened on the list, with the title 1,052 px down.
  test('on a phone, a link to a pull request opens on it: the title, the way back, its place and the bottom bar (FR-24)', async function () {
    await startKiln(this.owner)
    await atWidth(390)
    await visit(`${PR}/226/conversation`)
    const frame = new PrFrameHarness(ember())
    const shell = new ShellHarness(ember())

    await frame.title.should.equal('Port the virtualizer test file')
    await value(() => shell.headingTop()).should.be.below(120)
    await frame.back.should.equal('Lattice plan')
    await frame.position.should.equal('2 of 4')
    await frame.branches.should.match(/^\S+, \d+ commits? into \S+$/)
    await frame.tabs.should.have.length(6)
    await value(async () => (await frame.tabs()).map(tab => tab.replace(/ \d+$/, ''))).should.eql([
      'Conversation',
      'Files',
      'Checks',
      'Commits',
      'Documents',
      'Polish',
    ])
    await frame.bottomBar.should.eql(['Open on GitHub', 'Refresh'])
    await shell.scrollsSideways.should.be.false()
    await value(() => shell.smallControls('main')).should.eql([])
    await a11yAuditChecked()

    await frame.goBack()
    await value(currentURL).should.equal('/stack/joegaudet/ember-lattice/12')
  })

  test('on a phone, a pull request that Kiln cannot read has its words in the window, and no side scroll', async function () {
    await startKiln(this.owner)
    await atWidth(390)
    await visit(`${PR}/999/conversation`)

    await new PrFrameHarness(ember()).problem.should.match(/#999/)
    await new ShellHarness(ember()).scrollsSideways.should.be.false()
  })

  test('on a phone, the file list is a menu, and the tree of the drawer opens another pull request', async function () {
    await startKiln(this.owner)
    await atWidth(390)
    await visit(`${PR}/226/files`)
    const frame = new PrFrameHarness(ember())
    const files = new FilesHarness(ember())

    await files.treeIsMenu.should.equal(true)
    await frame.chips.should.eql(['LAT-42', 'WI-8', 'ADR-0003'])
    await new ShellHarness(ember()).inspectorShown.should.be.false()
    await a11yAuditChecked()
    // The sidebar is a drawer on a phone (FR-24): the button of the toolbar opens it first.
    await new ShellHarness(ember()).openMenu()
    await new SidebarHarness(ember()).openPr(229)
    await value(currentURL).should.equal(`${PR}/229/conversation`)
    await new ShellHarness(ember()).sidebarShown.should.be.false()
  })

  test('the route holds the file and the line: a fold and an unfold show the same line, in view and with the focus', async function () {
    await startKiln(this.owner)
    await atWidth(466)
    await visit(`${PR}/226/files?file=${encodeURIComponent(TESTS)}&line=44`)
    const frame = new PrFrameHarness(ember())
    const files = new FilesHarness(ember())
    // Line 44 of the tests file has the focus, and is in view.
    const atLine44 = async () => {
      await value(async () => (await files.focusedRow())?.[0]).should.equal(TESTS)
      await value(async () => (await files.focusedRow())?.[1]).should.match(/^44 \+/)
      await files.focusedInView.should.be.true()
    }
    await frame.layout.should.equal('phone')
    // The cover screen.
    await atLine44()

    await atWidth(626)

    await frame.layout.should.equal('panes')
    await files.current.should.equal(TESTS)
    await atLine44()
    await a11yAuditChecked()

    await atWidth(466)

    await frame.layout.should.equal('phone')
    await atLine44()
    await value(currentURL).should.equal(
      `${PR}/226/files?file=${encodeURIComponent(TESTS)}&line=44`,
    )
  })

  test('j writes the file in the route, and the route shows it again', async function () {
    await startKiln(this.owner)
    await atWidth(1280)
    await visit(`${PR}/226/files`)
    const files = new FilesHarness(ember())

    await files.press('j')

    const path = 'packages/virtual/src/virtualizer.ts'
    await files.current.should.equal(path)
    await value(currentURL).should.equal(`${PR}/226/files?file=${encodeURIComponent(path)}`)

    await visit(`${PR}/226/conversation`)
    await visit(`${PR}/226/files?file=${encodeURIComponent(path)}`)

    await files.current.should.equal(path)
    await value(async () => (await files.focusedRow())?.[0]).should.equal(path)
  })
})
