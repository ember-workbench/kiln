import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import { setupToaster, ToasterHarness } from '@ember-joinery/test-support'
import {
  DESKTOP,
  DemoStore,
  harnessedDocs,
  harnessedLinks,
  latticePlanPage,
  linksAnswer,
  listAnswer,
  listNode,
  pageAnswer,
  stack5Nodes,
  type LinksItemV3,
} from '@kiln/host'
import { REST } from '@kiln/github'
import {
  AccountSwitchHarness,
  SidebarHarness,
  ShellHarness,
  StackListHarness,
  StackPageHarness,
  TreeHarness,
} from '@kiln/test-support'
import {
  atWidth,
  callsOf,
  fakeHost,
  resetWidth,
  startKiln,
  withPolish,
} from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'
import { stack5Host, HAR_HISTORY } from 'kiln/stories/seed'
import type TeamHistoryService from 'kiln/services/team-history'
import type StackListService from 'kiln/services/stack-list'

const STACK = '/stack/joegaudet/ember-lattice'
const PAGE = 'joegaudet/ember-lattice:docs/prd/2026-12-01-lattice-plan/index.html'
const STACK5 = '/stack/joegaudet/harnessed/5'
/** The capabilities of the demo: Merge merges in the store (TP-9). */
const MERGES = { ...DESKTOP, merge: true }
const HAR_PLAN = '/plan/joegaudet/harnessed/prd/2026-12-01-playwright-driver'

/** Gives the history of HAR to Kiln: the forecast needs it (Kiln Tracker FR-24). */
const withHarHistory = (owner: Owner) =>
  (owner.lookup('service:team-history') as TeamHistoryService).use('HAR', HAR_HISTORY)

/** Stack #142: two pull requests that name no issue, so the stack has no plan. */
const stack142 = () => {
  const stack = { number: 142, size: 2, baseRefName: 'main' }
  return [
    listNode({
      number: 301,
      headRefName: 'b',
      baseRefName: 'a',
      stack,
      stackEntry: { position: 2 },
    }),
    listNode({ number: 300, headRefName: 'a', stack, stackEntry: { position: 1 } }),
  ]
}

module('Acceptance | the stack page (FR-17, FR-18, NFR-8, NFR-9)', function (hooks) {
  setupApplicationTest(hooks)
  setupToaster(hooks)
  hooks.afterEach(() => resetWidth())

  test('a stack whose pull requests link one PRD has the title of the PRD, four tiles and the plan panel (FR-17)', async function () {
    await startKiln(this.owner)
    await visit(`${STACK}/12`)
    const page = new StackPageHarness(ember())

    await page.title.should.equal('Lattice plan')
    await page.overline.should.equal('Stack #12 · 4 pull requests · base main')
    await page.tiles.should.contain('Plan 2 work items')
    await page.prs.should.eql(['#231', '#229', '#226', '#224'])
    await page.hasPlanPanel.should.be.true()
    await a11yAuditChecked()
  })

  test('the Polish tile counts the pull requests with rounds (FR-17)', async function () {
    await startKiln(this.owner, withPolish(fakeHost()))
    await visit(`${STACK}/12`)

    await new StackPageHarness(ember()).notes.should.contain(
      '2 of 4 polished in 3 rounds. One ladder is stale.',
    )
    await a11yAuditChecked()
  })

  test('a stack with no plan has the title "Stack #142", and reads no PRD page (FR-17)', async function () {
    const { host } = await startKiln(this.owner, fakeHost(stack142()))
    await visit(`${STACK}/142`)
    const page = new StackPageHarness(ember())

    await page.title.should.equal('Stack #142')
    await page.tiles.should.contain('Plan No plan')
    await page.planMessage.should.equal('The pull requests of this stack link no plan.')
    await value(() => callsOf(host)).should.not.contain('KilnPage joegaudet')
    await a11yAuditChecked()
  })

  test('the plan panel shows each work item of the plan and the requirements of the PRD page (FR-18)', async function () {
    const { host } = await startKiln(this.owner)
    await visit(`${STACK}/12`)
    const page = new StackPageHarness(ember())

    await page.workItems.should.eql([
      'WI-7 Add the virtual package #224 Ready',
      'WI-8 Port the virtualizer tests #229 To review',
    ])
    await page.requirements.should.eql(['FR-1 ready', 'FR-3 review', 'NFR-1 review'])
    await value(() => callsOf(host)).should.contain('KilnPage joegaudet')
    await a11yAuditChecked()
  })

  test('a PRD page that GitHub cut is not parsed, and the panel says so (FR-18, FW-4)', async function () {
    const cut = { text: latticePlanPage().slice(0, 400), truncated: true as const }
    await startKiln(this.owner, fakeHost().respond('KilnPage', pageAnswer({ [PAGE]: cut })))
    await visit(`${STACK}/12`)
    const page = new StackPageHarness(ember())

    await page.planMessage.should.equal('The PRD page is too large to read.')
    await page.requirements.should.eql(['FR-1 ready', 'FR-3 review', 'NFR-1 review'])
    await a11yAuditChecked()
  })

  test('a PRD page that is not on the default branch shows the requirements of links.json (FR-18)', async function () {
    await startKiln(this.owner, fakeHost().respond('KilnPage', pageAnswer({})))
    await visit(`${STACK}/12`)
    const page = new StackPageHarness(ember())

    await page.planMessage.should.equal(
      'Kiln cannot find docs/prd/2026-12-01-lattice-plan/index.html on the default branch.',
    )
    await page.requirements.should.contain('FR-1 ready')
    await a11yAuditChecked()
  })

  test('a PRD page read that failed is read again on the next visit (FR-18)', async function () {
    const host = fakeHost().respond('KilnPage', new Error('Bad gateway'))
    await startKiln(this.owner, host)
    await visit(`${STACK}/12`)
    const page = new StackPageHarness(ember())
    await page.planMessage.should.equal('Bad gateway')

    host.respond('KilnPage', pageAnswer())
    await visit('/')
    await visit(`${STACK}/12`)

    await page.planMessage.should.equal('')
    await a11yAuditChecked()
  })

  test('an account switch on the stack page reads the PRD page again for the new account (FR-18)', async function () {
    const host = fakeHost(undefined, ['joegaudet', 'jg-review'])
    await startKiln(this.owner, host)
    await visit(`${STACK}/12`)
    await value(() => callsOf(host)).should.contain('KilnPage joegaudet')

    await new SidebarHarness(ember()).openAccount()
    await new AccountSwitchHarness(ember()).select('jg-review')

    await value(() => callsOf(host)).should.contain('KilnPage jg-review')
    await new StackPageHarness(ember()).planMessage.should.equal('')
    await a11yAuditChecked()
  })

  test('a stack that is not in the list says so (FR-17)', async function () {
    await startKiln(this.owner)
    await visit(`${STACK}/99`)
    const page = new StackPageHarness(ember())

    await page.title.should.equal('Stack #99')
    await page.planMessage.should.equal(
      'Kiln has no Stack #99 of joegaudet/ember-lattice in your list.',
    )
    await a11yAuditChecked()
  })

  test('the label of a stack in the list opens its stack page (FR-17)', async function () {
    await startKiln(this.owner)
    await visit('/?view=cards')

    await new StackListHarness(ember()).cards.openStack()

    await value(currentURL).should.equal(`${STACK}/12`)
    await new StackPageHarness(ember()).title.should.equal('Lattice plan')
    await a11yAuditChecked()
  })

  test('at 390 CSS px the stack page has one column and nothing scrolls to the side (NFR-9)', async function () {
    await startKiln(this.owner)
    await visit(`${STACK}/12`)
    await atWidth(390)

    await new ShellHarness(ember()).scrollsSideways.should.be.false()
    await new StackPageHarness(ember()).columns.should.equal(1)
    await a11yAuditChecked()
  })

  test('Stack #5 has the header of the board: crumbs, overline, name and chips (FR-17)', async function () {
    await startKiln(this.owner, stack5Host())
    await visit(STACK5)
    const page = new StackPageHarness(ember())

    await page.crumbs.should.equal('Stacks › joegaudet/harnessed › Stack #5')
    await page.overline.should.equal('Stack #5 · 4 pull requests · base main')
    await page.title.should.equal('Playwright driver')
    await page.chips.should.eql(['PRD · Playwright driver', 'HAR-58'])
    await a11yAuditChecked()
  })

  test('the four tiles of Stack #5 show the forecast, the polish, the reviews and the checks (FR-17)', async function () {
    withHarHistory(this.owner)
    await startKiln(this.owner, stack5Host())
    await visit(STACK5)
    const page = new StackPageHarness(ember())

    await page.tiles.should.eql([
      'Plan 1 to 3 weeks most likely 1.5',
      'Polish 90 mean health',
      'Review 2 to do',
      'Checks 1 failing',
    ])
    await page.notes.should.eql([
      '15 d of 18 d are left. 4 of 5 work items have a pull request.',
      '3 of 4 polished in 6 rounds. One ladder is stale.',
      'Re-review #142, then review #144.',
      '#142: e2e (webkit).',
    ])
    await a11yAuditChecked()
  })

  test('the header of each card of Stack #5 shows the state, the checks, the lines, the author and the age (board Main)', async function () {
    await startKiln(this.owner, stack5Host())
    await visit(STACK5)
    const page = new StackPageHarness(ember())

    await page.heads.should.eql([
      'Draft Checks run +188 −4 dokafor · 40 min ago',
      'To review 12 checks +412 −38 dokafor · 2 h ago',
      'Re-review 1 failing +236 −71 dokafor · 19 h ago',
      'Ready to merge 11 checks +164 −210 You approved · 1 d ago',
    ])
    await page.railFoot.should.equal('main at 3e9f0c2 · the stack needs no restack')
    await a11yAuditChecked()
  })

  test('with no history of the team, the Plan tile shows the work items and the days (FR-17)', async function () {
    await startKiln(this.owner, stack5Host())
    await visit(STACK5)
    const page = new StackPageHarness(ember())

    await page.tiles.should.contain('Plan 5 work items')
    await page.notes.should.contain('15 d of 18 d are left. 4 of 5 work items have a pull request.')
    await a11yAuditChecked()
  })

  test('the link of the Plan tile opens the Plan page (FR-17, FR-19)', async function () {
    withHarHistory(this.owner)
    await startKiln(this.owner, stack5Host())
    await visit(STACK5)

    await new StackPageHarness(ember()).openForecast()

    await value(currentURL).should.equal(HAR_PLAN)
    await a11yAuditChecked()
  })

  test('the PRD card of Stack #5 shows the progress and each work item of the plan (FR-18)', async function () {
    await startKiln(this.owner, stack5Host())
    await visit(STACK5)
    const page = new StackPageHarness(ember())

    await page.progress.should.equal(
      'Work items: 1 ready, 2 in review, 1 draft, 1 with no pull request',
    )
    await page.workItems.should.eql([
      'WI-1 The runner, on its own #141 Ready',
      'WI-2 The driver interface #142 Re-review',
      'WI-3 The Playwright driver #144 To review',
      'WI-4 The fixtures #145 Draft',
      'WI-5 The guide of the driver No PR',
    ])
    await page.openPlan()
    await value(currentURL).should.equal(HAR_PLAN)
    await a11yAuditChecked()
  })

  test('the requirements of Stack #5 have the state of the pull request that covers them (FR-18)', async function () {
    await startKiln(this.owner, stack5Host())
    await visit(STACK5)
    const page = new StackPageHarness(ember())

    await page.coverage.should.equal('7 of 9 covered')
    await page.waiting.should.equal('FR-8 and FR-9 wait on WI-5.')
    await page.requirements.should.eql([
      'FR-1 ready',
      'FR-2 review',
      'FR-3 review',
      'FR-4 review',
      'FR-5 review',
      'FR-6 review',
      'FR-7 draft',
      'FR-8 none',
      'FR-9 none',
      'NFR-1 ready',
      'NFR-2 review',
      'NFR-3 draft',
    ])
    await a11yAuditChecked()
  })

  test('the decisions of Stack #5 name the pull requests that use them (FR-18)', async function () {
    await startKiln(this.owner, stack5Host())
    await visit(STACK5)

    await new StackPageHarness(ember()).decisions.should.eql([
      'ADR-0011 Drivers implement one interface. #142, #144',
      'DEC-2 The runner owns the browser, and the driver only drives it. #141, #142',
    ])
    await a11yAuditChecked()
  })

  // Two plans can each have a DEC-2. The panel shows the first plan of the stack.
  test('the decisions of another plan that a pull request links are not in the plan panel', async function () {
    const links = harnessedLinks()
    const items: Record<string, LinksItemV3> = links.items
    const [first] = Object.values(items)
    const other = 'prd/2026-12-20-reporter'
    const issues: Record<string, string[]> = links.issues
    issues['HAR-62']!.push(`${other}#WI-1`)
    items[`${other}#WI-1`] = { ...first!, title: 'The reporter', decisions: ['DEC-2'] }
    const docs = { ...harnessedDocs(), 'docs/links.json': JSON.stringify(links) }
    const host = stack5Host().respond('KilnLinks', linksAnswer({ 'joegaudet/harnessed': docs }))
    await startKiln(this.owner, host)
    await visit(STACK5)

    await new StackPageHarness(ember()).decisions.should.eql([
      'ADR-0011 Drivers implement one interface. #142, #144',
      'DEC-2 The runner owns the browser, and the driver only drives it. #141, #142',
    ])
    await a11yAuditChecked()
  })

  // Board Main: the bottom pull request is ready to merge, so the header offers "Merge #141".
  test('the header of Stack #5 has Refresh, Open on GitHub and "Merge #141" (board Main)', async function () {
    await startKiln(this.owner, stack5Host())
    await visit(STACK5)

    await new StackPageHarness(ember()).actions.should.eql([
      'Refresh',
      'Open on GitHub',
      'Merge #141',
    ])
    await a11yAuditChecked()
  })

  // Kiln plan WI-6 is not built: in the app, Merge opens the merge box of GitHub (the review found
  // that a merge with one click, with no check and no merge method, is not safe).
  test('with no in-app merge, "Merge #141" opens the pull request on GitHub in a new tab', async function () {
    const { host } = await startKiln(this.owner, stack5Host())
    await visit(STACK5)
    const page = new StackPageHarness(ember())

    await page.mergeUrl.should.equal('https://github.com/joegaudet/harnessed/pull/141')
    await value(() => host.calls.map(call => call.operation)).should.not.include(
      'PUT /repos/joegaudet/harnessed/pulls/141/merge',
    )
    await a11yAuditChecked()
  })

  // Three-pane plan TP-9: the demo merges in its store, then Kiln reads the list again.
  test('with the merge of the demo, "Merge #141" merges the pull request, and the stack closes the gap', async function () {
    const store = new DemoStore()
    const host = stack5Host(MERGES)
      .respond('KilnList', () => listAnswer(store.list(stack5Nodes())))
      .respond(`PUT ${REST.merge.path('joegaudet', 'harnessed', 141)}`, () => {
        store.merge('joegaudet/harnessed', 141)
        return { data: { sha: 'abc', merged: true, message: 'Pull Request successfully merged' } }
      })
    await startKiln(this.owner, host)
    await visit(STACK5)
    const page = new StackPageHarness(ember())

    await page.merge()

    await value(() => host.calls.map(call => call.operation)).should.include(
      'PUT /repos/joegaudet/harnessed/pulls/141/merge',
    )
    await value(() => new ToasterHarness().titles).should.eql(['Merged #141'])
    await page.actions.should.eql(['Refresh', 'Open on GitHub'])
    // #141 was the one that is ready: the line of the stack has no ready pull request now.
    await new SidebarHarness(ember()).tree.should.include(
      'Playwright driver harnessed #5, 1 failing',
    )
    await a11yAuditChecked()
  })

  test('a refused merge says why, and the stack does not change', async function () {
    const host = stack5Host(MERGES).respond(
      `PUT ${REST.merge.path('joegaudet', 'harnessed', 141)}`,
      new Error('Head branch was modified. Review and try the merge again.'),
    )
    await startKiln(this.owner, host)
    await visit(STACK5)
    const page = new StackPageHarness(ember())

    await page.merge()

    await value(() => new ToasterHarness().titles).should.eql([
      'GitHub did not merge #141: Head branch was modified. Review and try the merge again.',
    ])
    await page.actions.should.eql(['Refresh', 'Open on GitHub', 'Merge #141'])
    await a11yAuditChecked()
  })

  test('a second click while the merge runs sends no second merge', async function () {
    const host = stack5Host(MERGES)
    await startKiln(this.owner, host)
    await visit(STACK5)
    const stackList = this.owner.lookup('service:stack-list') as StackListService
    const pr = stackList.memberOf('joegaudet/harnessed', 141)!.member.pr

    await Promise.all([stackList.merge(pr), stackList.merge(pr)])

    await value(
      () => host.calls.filter(call => call.operation.endsWith('/pulls/141/merge')).length,
    ).should.equal(1)
    await a11yAuditChecked()
  })

  test('a stack with no pull request ready to merge has no Merge button', async function () {
    // #300 at the bottom waits for a review.
    const nodes = stack142().map(node =>
      node.number === 300 ? { ...node, reviewDecision: 'REVIEW_REQUIRED' as const } : node,
    )
    await startKiln(this.owner, fakeHost(nodes))
    await visit(`${STACK}/142`)

    await new StackPageHarness(ember()).actions.should.eql(['Refresh', 'Open on GitHub'])
  })

  // Board Main: the rail marks the pull request that waits for its first review, in amber.
  test('the rail of Stack #5 marks #144, the next pull request to review (board Main)', async function () {
    await startKiln(this.owner, stack5Host())
    await visit(STACK5)

    await new StackPageHarness(ember()).current.should.equal('3/4')
    await a11yAuditChecked()
  })

  test('the PRD card of Stack #5 has the status, the owner and the last update of the PRD page (board Main)', async function () {
    await startKiln(this.owner, stack5Host())
    await visit(STACK5)
    const page = new StackPageHarness(ember())

    await page.prdStatus.should.equal('Approved')
    await page.prdSource.should.equal(
      'From docs/prd/2026-12-01-playwright-driver/index.html at the head of the default branch. Joe Gaudet · updated 2026-12-03.',
    )
    await a11yAuditChecked()
  })

  // Board Main: the switch shows the stack as ladders, as a graph or as a tree. The view is in the URL.
  test('the switch of Stack #5 shows the stack as ladders, as a graph or as a tree (board Main)', async function () {
    await startKiln(this.owner, stack5Host())
    await visit(STACK5)
    const page = new StackPageHarness(ember())
    await page.views.should.eql(['Ladders', 'Graph', 'Tree'])
    await page.view.should.equal('Ladders')
    await page.shown.should.equal('ladders')

    await page.chooseView('Tree')
    await value(currentURL).should.equal(`${STACK5}?view=tree`)
    await page.shown.should.equal('tree')
    await new TreeHarness(ember()).should.not.be.absent()

    await page.chooseView('Graph')
    await page.shown.should.equal('graph')
    await page.prs.should.eql(['#145', '#144', '#142', '#141'])
    await a11yAuditChecked()
  })
})
