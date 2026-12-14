import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DropdownMenuHarness } from '@ember-joinery/test-support'
import { listAnswer, listNode, stack5Nodes } from '@kiln/host'
import { SearchHarness, ShellHarness, StackPageHarness } from '@kiln/test-support'
import { stack5Host } from 'kiln/stories/seed'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { fakeHost, resetWidth, startDesktop, startKiln } from 'kiln/tests/helpers/kiln'
import { startWeb, webPage } from 'kiln/tests/helpers/web'
import { value } from 'kiln/tests/helpers/value'

module('Acceptance | the sidebar tools of Kiln', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  // The search button of the sidebar finds the pull requests and the plans of the list.
  test('the search of the sidebar finds the pull requests and the plans of the list, and opens one', async function () {
    await startKiln(this.owner, stack5Host())
    await visit('/')
    const shell = new ShellHarness(ember())
    await shell.repo.should.equal('joegaudet/harnessed')

    await shell.openSearch()
    const search = new SearchHarness(ember())
    await search.search('playwright')

    await search.results.should.eql([
      'Playwright driver Plan · joegaudet/harnessed',
      '#145 Add the Playwright fixtures joegaudet/harnessed',
      '#144 Add the Playwright driver joegaudet/harnessed',
    ])
    await a11yAuditChecked('[data-test-kiln-search-dialog]')

    await search.search('nothing like this')
    await search.empty.should.equal('No pull request or plan matches.')

    await search.search('#141')
    await search.results.should.eql(['#141 Extract the runner joegaudet/harnessed'])
    await search.open('#141')
    await value(currentURL).should.equal('/pr/joegaudet/harnessed/141/conversation')
  })

  // The repo picker of the sidebar lists the repos of the list, and a pick sets the repo of Insights.
  test('the repo picker lists the repos of the list, and a pick names the repo of Insights', async function () {
    const nodes = [
      ...stack5Nodes(),
      listNode({ number: 7, repository: { nameWithOwner: 'joegaudet/ember-lattice' } }),
    ]
    await startKiln(this.owner, stack5Host().respond('KilnList', listAnswer(nodes)))
    await visit('/')
    const shell = new ShellHarness(ember())
    await shell.repo.should.equal('joegaudet/harnessed')

    const menu = new DropdownMenuHarness('repo')
    await menu.open()
    await value(() => menu.items).should.eql(['joegaudet/harnessed', 'joegaudet/ember-lattice'])
    await menu.select('joegaudet/ember-lattice')

    await shell.repo.should.equal('joegaudet/ember-lattice')
    await shell.openNav('Insights')
    await value(currentURL).should.equal('/repo/joegaudet/ember-lattice/insights')
  })

  test('the search of the sidebar opens the Plan page of a plan', async function () {
    await startKiln(this.owner, stack5Host())
    await visit('/')

    await new ShellHarness(ember()).openSearch()
    const search = new SearchHarness(ember())
    await search.search('driver')
    await search.open('Plan · joegaudet/harnessed')

    await value(currentURL).should.equal(
      '/plan/joegaudet/harnessed/prd/2026-12-01-playwright-driver',
    )
    await new StackPageHarness(ember()).should.be.absent()
  })

  test('the PWA shows the sidebar on the paper, the centre on white and the amber primary (board Main)', async function () {
    await startWeb(this.owner, webPage())
    await visit('/')

    const shell = new ShellHarness(ember())
    await shell.brand.should.equal('Kiln')
    await shell.hasTopBar.should.equal(false)
    await value(() => shell.colors()).should.eql({
      sidebar: 'rgb(245, 244, 241)',
      main: 'rgb(255, 255, 255)',
      primary: 'rgb(180, 83, 9)',
    })
    await a11yAuditChecked()
  })

  test('the desktop window has no top bar and no footer: the toolbar is the drag region (NFR-1)', async function () {
    await startDesktop(this.owner, fakeHost(), 'win32')
    await visit('/')

    const shell = new ShellHarness(ember())
    await shell.brand.should.equal('Kiln')
    await shell.hasTopBar.should.equal(false)
    await shell.hasFooter.should.equal(false)
    await shell.toolbar.should.match(/^Stacks/)
    await a11yAuditChecked()
  })

  test('the sidebar has the links Stacks, Review requests, Plans and Insights, and Review requests reads that list (FR-20)', async function () {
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
})
