import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, settled, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DropdownMenuHarness } from '@ember-joinery/test-support'
import { kilnStack3Nodes, listAnswer, operateAnswer, stack12Nodes } from '@kiln/host'
import { SearchHarness, ShellHarness, SidebarHarness } from '@kiln/test-support'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { atWidth, fakeHost, resetWidth, startKiln } from 'kiln/tests/helpers/kiln'
import { startWeb, webPage } from 'kiln/tests/helpers/web'
import { value } from 'kiln/tests/helpers/value'

/** Stack #12 of ember-lattice and Stack #3 of kiln, as board Sidebar draws them. */
const boardHost = () =>
  fakeHost().respond(
    'KilnList',
    listAnswer([...stack12Nodes(), ...kilnStack3Nodes()], { reviews: 2, inbox: 3 }),
  )

/** Finding 4 of the app polish: one line for each stack, as the approved board draws them. */
const STACKS = ['Lattice plan ember-lattice #12, 1 failing, 1 ready', 'Stack #3 kiln #3, 1 ready']
/** The pull requests of Stack #12: they show on the page of one of them. */
const PRS_12 = [
  '#231 Add row pinning to the virtualizer, Checks run',
  '#229 Measure rows with ResizeObserver, Checks fail',
  '#226 Port the virtualizer test file, Needs restack',
  '#224 Add the virtual package, Checks pass',
]
const ON_229 = [STACKS[0]!, ...PRS_12, STACKS[1]!]

// The sidebar of the three panes (TP-2, board Sidebar).
module('Acceptance | the sidebar', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  test('the head has the mark, the name and the account, and the nav has the links of the board', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')
    const shell = new ShellHarness(ember())
    const sidebar = new SidebarHarness(ember())

    await sidebar.mark.should.equal('K')
    await shell.brand.should.equal('Kiln')
    await sidebar.account.should.equal('joegaudet')
    await shell.nav.should.eql(['Stacks 2', 'Inbox 3', 'Review requests 2'])
    await shell.navCurrent.should.equal('Stacks')
    await a11yAuditChecked()
  })

  // Finding 7: a typed character changes its size and weight with the font.
  test('each link of the nav has a line icon of 16 px with a stroke of 1.75, and no typed character', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')

    await value(() => new SidebarHarness(ember()).navIcons()).should.eql([
      [16, 16, '1.75'],
      [16, 16, '1.75'],
      [16, 16, '1.75'],
    ])
  })

  // Finding 4: the Stacks page lists each pull request, so the sidebar does not list them again.
  test('on the Stacks page, the sidebar has one line for each stack and no pull request', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')
    const sidebar = new SidebarHarness(ember())

    await sidebar.tree.should.eql(STACKS)
    await sidebar.currentPr.should.equal('')
    await sidebar.currentStack.should.equal('')
    await a11yAuditChecked()
  })

  test('the line of a stack opens its page and is the current one; its pull requests show on the page of one', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')
    const sidebar = new SidebarHarness(ember())

    await sidebar.openStack('joegaudet/ember-lattice', 'Stack #12')
    await value(currentURL).should.equal('/stack/joegaudet/ember-lattice/12')
    await sidebar.tree.should.eql(STACKS)
    await sidebar.currentStack.should.equal(STACKS[0]!)
    await a11yAuditChecked()

    await visit('/pr/joegaudet/ember-lattice/226/conversation')
    await sidebar.tree.should.eql(ON_229)
    await sidebar.openPr(229)
    await value(currentURL).should.equal('/pr/joegaudet/ember-lattice/229/conversation')
    await sidebar.currentPr.should.equal(PRS_12[1]!)
    await sidebar.currentStack.should.equal(STACKS[0]!)
  })

  // Finding 2: on Stack #5 the account, the settings and the theme were 1,580 px down.
  test('on a long page the sidebar stays in the window, with the account and the settings at its foot', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/stack/joegaudet/ember-lattice/12')
    await atWidth(1440)
    const sidebar = new SidebarHarness(ember())

    for (const scroll of [0, 600]) {
      const [top, bottom, height] = await sidebar.footInWindow(scroll)
      await value(() => top).should.equal(0)
      await value(() => bottom).should.equal(height)
    }
  })

  test('a link to a pull request shows its stack too, with that pull request as the current one', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/pr/joegaudet/ember-lattice/229/conversation')
    const sidebar = new SidebarHarness(ember())

    await sidebar.tree.should.eql(ON_229)
    await sidebar.currentPr.should.equal(PRS_12[1]!)
    // Board Main marks Stacks on the page of a pull request.
    await new ShellHarness(ember()).navCurrent.should.equal('Stacks')
    await a11yAuditChecked()
  })

  test('Inbox opens the Inbox list, which reads the involves search (DEC-4)', async function () {
    const { host } = await startKiln(this.owner, boardHost())
    await visit('/')
    const shell = new ShellHarness(ember())

    await shell.openNav('Inbox')
    await value(currentURL).should.equal('/?list=inbox')
    await shell.navCurrent.should.equal('Inbox')
    await shell.title.should.equal('Inbox')
    const searches = () =>
      host.calls.filter(call => call.operation === 'KilnList').map(call => call.variables['search'])
    await value(searches).should.include('is:pr is:open archived:false involves:@me -author:@me')
    await a11yAuditChecked()
  })

  // The lines are the stacks of the user (the Created list) on each list.
  test('on Review requests, the sidebar still has the stacks of the user', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/?list=review-requests')

    await new SidebarHarness(ember()).tree.should.eql(STACKS)
    await a11yAuditChecked()
  })

  test('a link to a stack reads the Created list one time', async function () {
    const { host } = await startKiln(this.owner, boardHost())
    await visit('/stack/joegaudet/ember-lattice/12')

    await new SidebarHarness(ember()).tree.should.eql(STACKS)
    await value(() => host.calls.filter(call => call.operation === 'KilnList').length).should.equal(
      1,
    )
    await a11yAuditChecked()
  })

  test('a sign-in after the start reads the counts of Operate for the sidebar', async function () {
    const host = fakeHost()
      .serve('GET', '/flags', 200, {
        generatedAt: '2026-12-06T21:00:00Z',
        flags: { 'tracker.operate': { value: true, variation: 'on' } },
      })
      .serve('GET', '/operate', 200, operateAnswer())
    await visit('/')
    await startKiln(this.owner, host)
    await settled()

    await new ShellHarness(ember()).nav.should.contain('Operate 5 flags')
    await a11yAuditChecked()
  })

  test('one flag of Benchdog is "1 flag"', async function () {
    const answer = operateAnswer()
    const flags = (answer['flags'] as { source: string }[]).filter(f => f.source === 'benchdog')
    const host = fakeHost()
      .serve('GET', '/flags', 200, {
        generatedAt: '2026-12-06T21:00:00Z',
        flags: { 'tracker.operate': { value: true, variation: 'on' } },
      })
      .serve('GET', '/operate', 200, { ...answer, flags: flags.slice(0, 1) })
    await startKiln(this.owner, host)
    await visit('/')

    await new ShellHarness(ember()).nav.should.contain('Operate 1 flag')
    await a11yAuditChecked()
  })

  test('the foot has the user, the time of the list, the settings and the theme', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')
    const sidebar = new SidebarHarness(ember())
    const dark = () => document.documentElement.classList.contains('dark')

    await sidebar.foot.should.match(/^J joegaudet Updated \d{1,2}:\d\d( [AP]M)?$/)
    await sidebar.themeLabel.should.equal('Use the dark theme')
    await sidebar.toggleTheme()
    await value(dark).should.be.true()
    await sidebar.themeLabel.should.equal('Use the light theme')
    await a11yAuditChecked()
    await sidebar.toggleTheme()
    await value(dark).should.be.false()

    await sidebar.openSettings()
    await value(currentURL).should.equal('/settings/white-label')
    await new ShellHarness(ember()).title.should.equal('White label')
    await a11yAuditChecked()
  })

  test('⌘K and the search field open the search of the pull requests', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')
    const shell = new ShellHarness(ember())

    await shell.press('ControlOrMeta+k')
    const search = new SearchHarness(ember())
    await search.search('#229')
    await search.results.should.eql([
      '#229 Measure rows with ResizeObserver joegaudet/ember-lattice',
    ])
    await a11yAuditChecked('[data-test-kiln-search-dialog]')
    await search.open('#229')
    await value(currentURL).should.equal('/pr/joegaudet/ember-lattice/229/conversation')

    await new SidebarHarness(ember()).openSearch()
    await search.search('kiln stack rail')
    await search.empty.should.equal('No pull request or plan matches.')
  })

  test('with the sidebar hidden, ⌘K still opens the search', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')
    const shell = new ShellHarness(ember())

    await shell.press('ControlOrMeta+b')
    await shell.press('ControlOrMeta+k')

    const search = new SearchHarness(ember())
    await search.search('#229')
    await search.results.should.eql([
      '#229 Measure rows with ResizeObserver joegaudet/ember-lattice',
    ])
    await a11yAuditChecked('[data-test-kiln-search-dialog]')
  })

  test('the account switch of the PWA has the account and Sign out', async function () {
    await startWeb(this.owner, webPage({ callback: true }))
    await visit('/')
    const sidebar = new SidebarHarness(ember())

    await sidebar.account.should.equal('joegaudet')
    const menu = new DropdownMenuHarness('account')
    await menu.open()
    await value(() => menu.items).should.include('Sign out')
  })
})
