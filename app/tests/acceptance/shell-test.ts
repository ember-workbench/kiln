import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { SheetHarness } from '@ember-joinery/test-support'
import { ShellHarness, SidebarHarness } from '@kiln/test-support'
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
    // The sidebar is 280 px with its line, at the start (the approved board of the app polish); the centre is beside it.
    const panes = await shell.panes()
    await value(() => panes.sidebar.width).should.equal(280)
    await value(() => panes.main.x - panes.sidebar.x).should.equal(280)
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

  // TP-13 (owner decision 19): each side bar has a window splitter. The user resizes the bar and
  // stows it, and Kiln keeps one statechart of the bars (ShellBars of @kiln/host).
  test('the separator of the sidebar resizes it with the keys of a window splitter, and Enter stows it (TP-13)', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(1440)
    const shell = new ShellHarness(ember())

    await shell.separator('sidebar').should.eql({
      label: 'Resize the sidebar',
      value: 280,
      min: 240,
      max: 480,
    })
    await shell.pressSeparator('sidebar', 'ArrowRight')
    await value(async () => (await shell.panes()).sidebar.width).should.equal(296)
    await shell.pressSeparator('sidebar', 'ArrowLeft')
    await shell.pressSeparator('sidebar', 'ArrowLeft')
    await value(async () => (await shell.panes()).sidebar.width).should.equal(264)
    await shell.pressSeparator('sidebar', 'Home')
    await value(async () => (await shell.panes()).sidebar.width).should.equal(240)
    await shell.pressSeparator('sidebar', 'End')
    await value(async () => (await shell.panes()).sidebar.width).should.equal(480)
    await shell.restoreSeparator('sidebar')
    await value(async () => (await shell.panes()).sidebar.width).should.equal(280)
    await a11yAuditChecked()

    await shell.pressSeparator('sidebar', 'Enter')
    await shell.sidebarShown.should.equal(false)
    await shell.press('ControlOrMeta+b')
    await shell.sidebarShown.should.equal(true)
    await value(async () => (await shell.panes()).sidebar.width).should.equal(280)
  })

  test('a drag of the separator resizes the sidebar, and a drag far under its minimum stows it (TP-13)', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(1440)
    const shell = new ShellHarness(ember())

    await shell.dragSeparator('sidebar', 60)
    await value(async () => (await shell.panes()).sidebar.width).should.equal(340)
    await value(async () => (await shell.panes()).main.x).should.equal(340)
    await shell.dragSeparator('sidebar', -300)
    await shell.sidebarShown.should.equal(false)
    await shell.showSidebar()
    await value(async () => (await shell.panes()).sidebar.width).should.equal(340)
  })

  test('a drag that the browser cancels ends the resize (TP-13)', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(1440)
    const shell = new ShellHarness(ember())

    await shell.dragSeparator('sidebar', 60, 'pointercancel')
    await shell.resizing('sidebar').should.be.false()
    await value(async () => (await shell.panes()).sidebar.width).should.equal(340)
  })

  test('the separator of the inspector resizes it, and a drag to the start makes it wider (TP-13)', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(1440)
    const shell = new ShellHarness(ember())

    await shell.separator('inspector').should.eql({
      label: 'Resize the inspector',
      value: 320,
      min: 280,
      max: 560,
    })
    await shell.dragSeparator('inspector', -80)
    await value(async () => (await shell.panes()).inspector.width).should.equal(400)
    await shell.pressSeparator('inspector', 'ArrowRight')
    await value(async () => (await shell.panes()).inspector.width).should.equal(384)
    // The Stacks page has no inspector button, so its inspector does not stow.
    await shell.dragSeparator('inspector', 400)
    await shell.inspectorShown.should.equal(true)
    await value(async () => (await shell.panes()).inspector.width).should.equal(280)
    await shell.restoreSeparator('inspector')
    await value(async () => (await shell.panes()).inspector.width).should.equal(320)
    await a11yAuditChecked()
  })

  // Open owner decision 3: from 600 to 1023 px the sidebar stays 272 px, so the page keeps its
  // room. The separator of the sidebar shows from 1024 px, where the sidebar is 280 px.
  test('from 600 to 1023 px the sidebar is 272 px and has no separator (TP-13, decision 3)', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(800)
    const shell = new ShellHarness(ember())

    await value(async () => (await shell.panes()).sidebar.width).should.equal(272)
    await shell.separator('sidebar').should.equal(null)
    await atWidth(1024)
    await value(async () => (await shell.panes()).sidebar.width).should.equal(280)
    await shell.separator('sidebar').should.not.equal(null)
    await a11yAuditChecked()
  })

  // Finding 1 of the app polish (FR-24): on a phone the page shows first. The sidebar is a drawer.
  test('under 600 px the page shows first, and the sidebar is not in the page (FR-24)', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(390)
    const shell = new ShellHarness(ember())

    await shell.sidebarShown.should.be.false()
    await shell.menuLabel.should.equal('Menu')
    await shell.menuOpen.should.be.false()
    const panes = await shell.panes()
    await value(() => panes.main.y).should.equal(0)
    await value(() => panes.main.width).should.equal(390)
    await value(() => shell.headingTop()).should.be.below(56)
    await shell.scrollsSideways.should.be.false()
    await value(() => shell.smallControls('toolbar')).should.eql([])
    await a11yAuditChecked()
  })

  test('on a phone the button opens the drawer; Escape, the scrim and the button of its head close it, and the focus goes back (FR-24)', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(390)
    const shell = new ShellHarness(ember())
    const closed = async () => {
      await shell.sidebarShown.should.be.false()
      await shell.menuOpen.should.be.false()
      await shell.menuFocused.should.be.true()
    }

    await shell.openMenu()
    await shell.sidebarShown.should.be.true()
    await shell.brand.should.equal('Kiln')
    await shell.nav.should.contain('Stacks 1')
    await value(() => shell.smallControls('sidebar')).should.eql([])
    // The drawer is a modal dialog, so the page behind it is inert.
    await a11yAuditChecked(new SheetHarness('menu').content!)
    await shell.escapeMenu()
    await closed()

    await shell.openMenu()
    await shell.pressScrim()
    await closed()

    await shell.openMenu()
    await shell.closeMenu()
    await closed()
  })

  test('a choice in the drawer closes it, and the focus goes back to the button of the new page (FR-24)', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(390)
    const shell = new ShellHarness(ember())

    await shell.openMenu()
    await shell.openNav('Inbox')
    await value(currentURL).should.equal('/?list=inbox')
    await shell.sidebarShown.should.be.false()
    await shell.menuFocused.should.be.true()

    // The link of the page that shows now changes no route, and it closes the drawer too.
    await shell.openMenu()
    await shell.openNav('Inbox')
    await shell.sidebarShown.should.be.false()

    // Another page has another toolbar, with its own button.
    await shell.openMenu()
    await new SidebarHarness(ember()).openSettings()
    await value(currentURL).should.equal('/settings/white-label')
    await shell.sidebarShown.should.be.false()
    await shell.menuFocused.should.be.true()
    await a11yAuditChecked()
  })

  test('⌘B opens and closes the drawer on a phone, and a wide window shows the sidebar again (FR-24)', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(390)
    const shell = new ShellHarness(ember())

    await shell.press('ControlOrMeta+b')
    await shell.sidebarShown.should.be.true()
    await atWidth(1440)
    await shell.sidebarShown.should.be.true()
    await shell.menuLabel.should.equal('')
    await atWidth(390)
    await shell.sidebarShown.should.be.false()
  })
})
