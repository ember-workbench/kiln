import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { SheetHarness } from '@ember-joinery/test-support'
import { NavSheetHarness, ShellHarness, WorkbenchFooterHarness } from '@kiln/test-support'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { atWidth, fakeHost, resetWidth, startDesktop, startKiln } from 'kiln/tests/helpers/kiln'
import { startWeb, webPage } from 'kiln/tests/helpers/web'
import { value } from 'kiln/tests/helpers/value'

module('Acceptance | the Workbench bar and footer of Kiln', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  // The narrow bar of the Joinery shells (web-stacked): under 768 px the row of links goes, and a
  // menu button opens a sheet with the same links. Before, the row scrolled and cut "Stacks".
  test('on a phone, the bar has a menu button, and its sheet has each link of the nav (FR-24)', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(390)
    const shell = new ShellHarness(ember())

    await shell.navShown.should.eql([])
    await shell.menuShown.should.equal(true)
    await shell.scrollsSideways.should.be.false()
    await shell.openMenu()
    const sheet = new NavSheetHarness(ember())
    await sheet.links.should.eql(['Stacks', 'Review requests', 'Plans', 'Insights'])
    await sheet.current.should.equal('Stacks')
    // Behind the modal sheet the page is inert: the audit reads the sheet.
    await a11yAuditChecked(new SheetHarness('nav').content!)

    await sheet.open('Plans')
    await value(currentURL).should.equal('/plans')
    await shell.menuOpen.should.equal(false)
    await a11yAuditChecked()
  })

  test('on a wide screen, the bar shows the row of links and no menu button (FR-20)', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(1280)
    const shell = new ShellHarness(ember())

    await shell.navShown.should.eql(['Stacks', 'Review requests', 'Plans', 'Insights'])
    await shell.menuShown.should.equal(false)
    await a11yAuditChecked()
  })

  test('the PWA shows the dark bar with the Kiln gem, the warm canvas and the amber primary (FR-20)', async function () {
    await startWeb(this.owner, webPage())
    await visit('/')

    const shell = new ShellHarness(ember())
    await shell.brand.should.equal('Kiln')
    await shell.gem.should.match(/icons\/kiln-gem\.svg$/)
    await value(() => shell.colors()).should.eql({
      bar: 'rgb(11, 11, 20)',
      canvas: 'rgb(246, 244, 241)',
      primary: 'rgb(180, 83, 9)',
    })
    await a11yAuditChecked()
  })

  test('the desktop title bar is the same dark bar with the Kiln gem (FR-20)', async function () {
    await startDesktop(this.owner, fakeHost(), 'win32')
    await visit('/')

    const shell = new ShellHarness(ember())
    await shell.brand.should.equal('Kiln')
    await shell.gem.should.match(/icons\/kiln-gem\.svg$/)
    await value(async () => (await shell.colors()).bar).should.equal('rgb(11, 11, 20)')
    await a11yAuditChecked()
  })

  test('the end of the page shows the Workbench footer with the Kiln entry (FR-21)', async function () {
    await startKiln(this.owner)
    await visit('/')

    await new ShellHarness(ember()).hasFooter.should.equal(true)
    const footer = new WorkbenchFooterHarness(ember())
    await footer.entry.should.equal('Kiln')
    await footer.links.should.include('Guide')
    await footer.links.should.include('More from Ember Workbench')
    await a11yAuditChecked()
  })

  test('the bar has the links Stacks, Review requests, Plans and Insights, and Review requests reads that list (FR-20)', async function () {
    const { host } = await startKiln(this.owner)
    await visit('/')
    const shell = new ShellHarness(ember())

    await shell.nav.should.eql(['Stacks', 'Review requests', 'Plans', 'Insights'])
    await shell.navCurrent.should.equal('Stacks')

    await shell.openNav('Review requests')
    await value(currentURL).should.equal('/?list=review-requests')
    await shell.navCurrent.should.equal('Review requests')
    await shell.title.should.equal('Review requests')
    const searches = () =>
      host.calls.filter(call => call.operation === 'KilnList').map(call => call.variables['search'])
    await value(searches).should.include('is:pr is:open archived:false review-requested:@me')

    await shell.openNav('Stacks')
    await value(currentURL).should.equal('/')
    await shell.navCurrent.should.equal('Stacks')
    await shell.title.should.equal('Stacks')
    await a11yAuditChecked()
  })

  test('the desktop app has no Workbench footer: its policy blocks the footer images and links (FR-21)', async function () {
    await startDesktop(this.owner, fakeHost(), 'win32')
    await visit('/')

    const shell = new ShellHarness(ember())
    await shell.brand.should.equal('Kiln')
    await shell.hasFooter.should.equal(false)
  })
})
