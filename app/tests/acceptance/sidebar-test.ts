import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, settled, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DropdownMenuHarness } from '@ember-joinery/test-support'
import { kilnStack3Nodes, listAnswer, operateAnswer, stack12Nodes } from '@kiln/host'
import { SearchHarness, ShellHarness, SidebarHarness } from '@kiln/test-support'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { startWeb, webPage } from 'kiln/tests/helpers/web'
import { value } from 'kiln/tests/helpers/value'

/** Stack #12 of ember-lattice and Stack #3 of kiln, as board Sidebar draws them. */
const boardHost = () =>
  fakeHost().respond(
    'KilnList',
    listAnswer([...stack12Nodes(), ...kilnStack3Nodes()], { reviews: 2, inbox: 3 }),
  )

const TREE = [
  'joegaudet/ember-lattice 1 stack',
  'Stack #12 4 into main',
  '4/4 #231 Add row pinning to the virtualizer ◌',
  '3/4 #229 Measure rows with ResizeObserver ✕',
  '2/4 #226 Port the virtualizer test file ↻',
  '1/4 #224 Add the virtual package ✓',
  'joegaudet/kiln 1 stack',
  'Stack #3 2 into main',
  '2/2 #18 Show the plan in the inspector ◌',
  '1/2 #17 Move the stack rail to the sidebar ✓',
]

// The sidebar of the three panes (TP-2, board Sidebar).
module('Acceptance | the sidebar', function (hooks) {
  setupApplicationTest(hooks)

  test('the head has the mark, the name and the account, and the nav has the links of the board', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')
    const shell = new ShellHarness(ember())
    const sidebar = new SidebarHarness(ember())

    await sidebar.mark.should.equal('K')
    await shell.brand.should.equal('Kiln')
    await sidebar.account.should.equal('joegaudet')
    await shell.nav.should.eql(['Stacks', 'Inbox 3', 'Review requests 2'])
    await shell.navCurrent.should.equal('Stacks')
    await a11yAuditChecked()
  })

  test('the tree has each repo, its stacks and their pull requests, with one signal each', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')
    const sidebar = new SidebarHarness(ember())

    await sidebar.tree.should.eql(TREE)
    await sidebar.currentPr.should.equal('')
    await sidebar.toggleRepo('joegaudet/ember-lattice')
    await sidebar.tree.should.eql(['joegaudet/ember-lattice 1 stack', ...TREE.slice(6)])
    await a11yAuditChecked()
  })

  test('a pull request of the tree opens its page and is the current one; a stack head opens the stack', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')
    const sidebar = new SidebarHarness(ember())

    await sidebar.openPr(229)
    await value(currentURL).should.equal('/pr/joegaudet/ember-lattice/229/conversation')
    await sidebar.currentPr.should.equal('3/4 #229 Measure rows with ResizeObserver ✕')

    await sidebar.openStack('joegaudet/kiln', 'Stack #3')
    await value(currentURL).should.equal('/stack/joegaudet/kiln/3')
    await a11yAuditChecked()
  })

  test('a link to a pull request shows the tree too, with that pull request as the current one', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/pr/joegaudet/ember-lattice/229/conversation')
    const sidebar = new SidebarHarness(ember())

    await sidebar.tree.should.eql(TREE)
    await sidebar.currentPr.should.equal('3/4 #229 Measure rows with ResizeObserver ✕')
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

  // Board Sidebar: the tree is the stacks of the user (the Created list) on each list.
  test('on Review requests, the tree still has the stacks of the user', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/?list=review-requests')

    await new SidebarHarness(ember()).tree.should.eql(TREE)
    await a11yAuditChecked()
  })

  test('a link to a stack reads the Created list one time', async function () {
    const { host } = await startKiln(this.owner, boardHost())
    await visit('/stack/joegaudet/ember-lattice/12')

    await new SidebarHarness(ember()).tree.should.eql(TREE)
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

  test('the foot has the user, the time of the list and the points, the settings and the theme', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')
    const sidebar = new SidebarHarness(ember())
    const dark = () => document.documentElement.classList.contains('dark')

    await sidebar.foot.should.match(/^J joegaudet Updated \d{1,2}:\d\d( [AP]M)? · 4,9\d\d points$/)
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
