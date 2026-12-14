import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { ShellHarness } from '@kiln/test-support'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { atWidth, resetWidth, startKiln } from 'kiln/tests/helpers/kiln'
import { value } from 'kiln/tests/helpers/value'

// The three panes of the three-pane plan (TP-1, board Main): the sidebar, the centre with its
// slim toolbar, and the inspector. There is no top bar and no footer (D2).
module('Acceptance | the shell', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  test('shows the sidebar and the toolbar of the page, with no top bar and no footer', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(1440)
    const shell = new ShellHarness(ember())

    await shell.brand.should.equal('Kiln')
    await shell.hasTopBar.should.equal(false)
    await shell.hasFooter.should.equal(false)
    await shell.sidebarShown.should.equal(true)
    await shell.title.should.equal('Stacks')
    // The sidebar is 272 px with its line, at the start; the centre is beside it.
    const panes = await shell.panes()
    await value(() => panes.sidebar.width).should.equal(272)
    await value(() => panes.main.x - panes.sidebar.x).should.equal(272)
    await value(() => panes.main.y).should.equal(panes.sidebar.y)
    await a11yAuditChecked()
  })

  test('⌘B hides and shows the sidebar, and the buttons of the head and of the toolbar do too', async function () {
    await startKiln(this.owner)
    await visit('/')
    const shell = new ShellHarness(ember())

    await shell.press('ControlOrMeta+b')
    await shell.sidebarShown.should.equal(false)
    await shell.press('ControlOrMeta+b')
    await shell.sidebarShown.should.equal(true)

    await shell.hideSidebar()
    await shell.sidebarShown.should.equal(false)
    await a11yAuditChecked()
    await shell.showSidebar()
    await shell.sidebarShown.should.equal(true)
  })

  test('under 600 px the panes stack, one above the other, and nothing scrolls to the side (FR-24)', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(390)
    const shell = new ShellHarness(ember())

    const panes = await shell.panes()
    await value(() => panes.main.x).should.equal(panes.sidebar.x)
    await value(() => panes.main.y).should.be.above(panes.sidebar.y)
    await value(() => panes.sidebar.width).should.equal(panes.main.width)
    await shell.scrollsSideways.should.be.false()
    await a11yAuditChecked()
  })
})
