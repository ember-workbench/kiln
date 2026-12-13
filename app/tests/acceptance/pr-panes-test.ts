import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DialogHarness } from '@ember-joinery/test-support'
import { FilesHarness, LinksDialogHarness, PrFrameHarness } from '@kiln/test-support'
import { atWidth, resetWidth, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const PR = '/pr/ember-workbench/ember-lattice'
const TESTS = 'packages/virtual/tests/virtualizer.test.ts'
const RAIL_12 = [
  '4/4 #231 Add row pinning to the virtualizer',
  '3/4 #229 Measure rows with ResizeObserver',
  '2/4 #226 Port the virtualizer test file',
  '1/4 #224 Add the virtual package',
]

module('Acceptance | two panes, and a fold keeps the place (FR-25)', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  test('at 626 CSS px, the rail is next to the pull request, and chips take the place of the plan panel', async function () {
    await startKiln(this.owner)
    await atWidth(626)
    await visit(`${PR}/226/conversation`)
    const frame = new PrFrameHarness(ember())

    await frame.layout.should.equal('panes')
    await frame.rail.should.eql(RAIL_12)
    await frame.plan.should.eql([])
    await frame.chips.should.eql(['LAT-42', 'WI-8', 'ADR-0003'])
    await frame.stackMenu.should.equal('')
    await a11yAuditChecked()

    await frame.openChip('WI-8')

    const dialog = new LinksDialogHarness(ember())
    await dialog.title.should.equal('#226 Port the virtualizer test file')
    await a11yAuditChecked(new DialogHarness('links').content!)
  })

  test('at 626 CSS px, Files changed has the file list next to the diff, and the stack in a menu', async function () {
    await startKiln(this.owner)
    await atWidth(626)
    await visit(`${PR}/226/files`)
    const frame = new PrFrameHarness(ember())
    const files = new FilesHarness(ember())

    await files.treeIsMenu.should.equal(false)
    await files.tree.should.have.length(7)
    await files.views.should.eql([])
    await frame.rail.should.eql([])
    await frame.stackMenu.should.equal('Stack #12, 2 of 4')
    await a11yAuditChecked()
  })

  test('on a phone, the stack rail is a menu, and the file list is a menu', async function () {
    await startKiln(this.owner)
    await atWidth(390)
    await visit(`${PR}/226/files`)
    const frame = new PrFrameHarness(ember())
    const files = new FilesHarness(ember())

    await files.treeIsMenu.should.equal(true)
    await frame.chips.should.eql(['LAT-42', 'WI-8', 'ADR-0003'])
    await frame.stackMenu.should.equal('Stack #12, 2 of 4')
    await frame.rail.should.eql([])

    await frame.openStackMenu()

    await frame.rail.should.eql(RAIL_12)
    await a11yAuditChecked()
    await frame.selectInRail(229)
    await value(currentURL).should.equal(`${PR}/229/files`)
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
