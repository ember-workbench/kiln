import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { GridHarness } from '@ember-lattice/test-support'
import {
  FakeHost,
  linksAnswer,
  listAnswer,
  prAnswer,
  prNode,
  PWA,
  restackAnswer,
  stack12Nodes,
} from '@kiln/host'
import { GitHubError, GitHubErrorKind, type FileNode } from '@kiln/github'
import {
  PrFrameHarness,
  PrInspectorHarness,
  ShellHarness,
  SidebarHarness,
  StackListHarness,
} from '@kiln/test-support'
import { callsOf, fakeHost, startKiln, withPrAnswers } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { stack5Host } from 'kiln/stories/seed'
import { value } from 'kiln/tests/helpers/value'

const URL_226 = '/pr/joegaudet/ember-lattice/226/conversation'

/** Reads the queries of the PR frame that the fake answered, with their account. */
const prReads = (host: FakeHost) => () => callsOf(host).filter(call => call.startsWith('KilnPr'))
const tree = () => GridHarness.named(ember(), 'Created pull requests', [], 'treegrid')
const notFound = () =>
  new GitHubError(
    GitHubErrorKind.GraphQL,
    "Could not resolve to a Repository with the name 'joegaudet/secret'.",
    {
      type: 'NOT_FOUND',
    },
  )

module('Acceptance | the PR frame (FR-9)', function (hooks) {
  setupApplicationTest(hooks)

  // NFR-6: the Plan tab has no acceptance criteria now (the Plan page has them), so the frame
  // reads no PRD page.
  test('the frame of a pull request of a plan reads no PRD page', async function () {
    const { host } = await startKiln(this.owner, stack5Host())
    await visit('/pr/joegaudet/harnessed/144/conversation')

    await new PrFrameHarness(ember()).title.should.contain('Playwright')
    await value(() => callsOf(host)).should.not.contain('KilnPage joegaudet')
    await a11yAuditChecked()
  })

  test('a click on #226 opens it in place: "2 of 4 in stack #12", and the URL of its Conversation', async function () {
    const { host } = await startKiln(this.owner)
    await visit('/?view=cards')

    await new StackListHarness(ember()).openPr(226)

    await value(currentURL).should.equal(URL_226)
    const frame = new PrFrameHarness(ember())
    await frame.title.should.equal('Port the virtualizer test file')
    await frame.number.should.equal('#226')
    // Board Main: the toolbar has the breadcrumb, the place in the stack, Refresh, Open on GitHub
    // and the inspector button. The sidebar tree takes the place of the stack rail and of Back.
    await frame.crumbs.should.eql([
      'ember-lattice',
      'Stack #12',
      '#226 Port the virtualizer test file',
    ])
    await frame.position.should.equal('2 of 4')
    await frame
      .linkOf('Open on GitHub')
      .should.equal('https://github.com/joegaudet/ember-lattice/pull/226')
    await new ShellHarness(ember()).inspectorPressed.should.equal('true')
    await frame.overline.should.equal('Pull request · joegaudet/ember-lattice')
    await frame.branches.should.equal(
      'joegaudet wants to merge 4 commits into virtual/package from virtual/port-tests',
    )
    // The four signals of board Main as pills. #226 has no polish round, so no polish pill.
    await frame.signals.should.eql(['Approved', 'Checks pass', 'Needs restack', 'Ready'])
    await frame.tabs.should.eql([
      'Conversation 2',
      'Files changed 7',
      'Checks 4',
      'Commits 4',
      'Documents 2',
      'Polish 0',
    ])
    await frame.selectedTab.should.equal('Conversation 2')
    await new SidebarHarness(ember()).currentPr.should.equal(
      '#226 Port the virtualizer test file, Needs restack',
    )
    // The inspector of board Main: the Plan tab has the links of the pull request (FR-7).
    const inspector = new PrInspectorHarness(ember())
    await inspector.tabs.should.eql(['Plan', 'Review', 'Details'])
    await inspector.selectedTab.should.equal('Plan')
    await inspector.plan.should.eql([
      ['Issue', 'LAT-42 from the description: "Fixes LAT-42"'],
      ['Work item', 'WI-8 Port the virtualizer tests in the PRD Lattice plan'],
      ['Covers', 'FR-3, NFR-1'],
      ['Decisions', 'DEC-2'],
      ['ADRs', 'ADR-0003 Port the tests first'],
      ['Project', 'Lattice in Linear ↗'],
    ])
    await a11yAuditChecked()
    // One query for the frame (NFR-6). The list had read the links of the repo.
    await value(prReads(host)).should.eql(['KilnPr joegaudet'])
  })

  test('the Review and Details tabs of the inspector (board Main)', async function () {
    await startKiln(this.owner)
    await visit(URL_226)
    const inspector = new PrInspectorHarness(ember())

    await inspector.openTab('Review')

    await inspector.selectedTab.should.equal('Review')
    await inspector.mergeLine.should.equal('Ready to merge: #224. 1 to do: review #229.')
    await inspector.reviewers.should.equal('Approved.')
    await inspector
      .linkOf('Request a review')
      .should.equal('https://github.com/joegaudet/ember-lattice/pull/226')
    await a11yAuditChecked()

    await inspector.openTab('Details')

    await inspector.details.should.eql([
      ['Author', 'joegaudet'],
      ['Head', 'virtual/port-tests'],
      ['Base', 'virtual/package'],
      ['Opened', '1 d ago'],
      ['Labels', 'virtual'],
      ['Assignees', 'joegaudet'],
    ])
    await inspector.labels.should.eql(['virtual'])
    await inspector.assignees.should.eql(['joegaudet'])
    await a11yAuditChecked()
  })

  test('the inspector button hides the inspector of the PR frame, and shows it again', async function () {
    await startKiln(this.owner)
    await visit(URL_226)
    const shell = new ShellHarness(ember())

    await shell.toggleInspector()

    await shell.inspectorShown.should.be.false()
    await shell.inspectorPressed.should.equal('false')
    await shell.toggleInspector()
    await shell.inspectorShown.should.be.true()
    await shell.inspectorLabel.should.equal('Inspector')
  })

  test('the frame tells how many parts of the pull request Kiln cannot read (rebuild WI-6)', async function () {
    const files = prNode(226).files
    const bad = { additions: 1 } as unknown as FileNode
    const host = fakeHost().respond(
      'KilnPr',
      prAnswer({ 226: { files: { ...files, nodes: [bad, ...files.nodes.slice(1)] } } }),
    )
    await startKiln(this.owner, host)

    await visit(URL_226)

    const frame = new PrFrameHarness(ember())
    await frame.title.should.equal('Port the virtualizer test file')
    await frame.notice.should.equal('Kiln could not read 1 part of this pull request.')
    await a11yAuditChecked()
  })

  test('#229 in the sidebar replaces #226, and the Stack #12 crumb opens the stack page', async function () {
    await startKiln(this.owner)
    await visit(URL_226)
    const frame = new PrFrameHarness(ember())
    const sidebar = new SidebarHarness(ember())

    await sidebar.openPr(229)

    await value(currentURL).should.equal('/pr/joegaudet/ember-lattice/229/conversation')
    await frame.title.should.equal('Measure rows with ResizeObserver')
    await frame.position.should.equal('3 of 4')
    await sidebar.currentPr.should.equal('#229 Measure rows with ResizeObserver, Checks fail')
    await frame.openCrumb('Stack #12')
    await value(currentURL).should.equal('/stack/joegaudet/ember-lattice/12')
  })

  // Rebuild FR-9: a new open stops the read of the last pull request, and its late answer
  // does not show.
  test('#229 while #226 loads stops the read of #226, and the frame shows #229', async function () {
    const { host } = await startKiln(this.owner)
    await visit('/pr/joegaudet/ember-lattice/224/conversation')
    const frame = new PrFrameHarness(ember())
    await frame.title.should.equal('Add the virtual package')
    const release = host.hold('KilnPr', vars => vars['number'] === 226)

    const sidebar = new SidebarHarness(ember())
    const toward226 = sidebar.openPr(226)
    // The fake has the read of #226, and holds it.
    await value(() =>
      host.calls.some(c => c.operation === 'KilnPr' && c.variables['number'] === 226),
    ).should.be.true()
    // The frame keeps #224 while it reads #226.
    await frame.title.should.equal('Add the virtual package')
    await sidebar.openPr(229)
    await toward226
    release()

    await value(() => host.stopped).should.eql(['KilnPr'])
    await value(currentURL).should.equal('/pr/joegaudet/ember-lattice/229/conversation')
    await frame.title.should.equal('Measure rows with ResizeObserver')
    await sidebar.currentPr.should.equal('#229 Measure rows with ResizeObserver, Checks fail')
    await a11yAuditChecked()
  })

  test('a tab is a link of the route, and the repo crumb opens the list', async function () {
    await startKiln(this.owner)
    await visit(URL_226)
    const frame = new PrFrameHarness(ember())

    await frame.openTab('Checks')
    await value(currentURL).should.equal('/pr/joegaudet/ember-lattice/226/checks')
    await frame.selectedTab.should.equal('Checks 4')
    await frame.openCrumb('ember-lattice')
    await value(currentURL).should.equal('/')
  })

  test('Enter on a pull request of the Tree opens it in the PR frame', async function () {
    await startKiln(this.owner)
    await visit('/')

    await tree().cell(3, 'review').focus()
    await tree().cell(3, 'review').press('Enter')

    await value(currentURL).should.equal(URL_226)
  })

  test('the desktop offers the other accounts for a pull request that the account cannot read', async function () {
    const host = fakeHost(stack12Nodes(), ['joegaudet', 'jg-review']).respond(
      'KilnPr',
      notFound(),
      'joegaudet',
    )
    await startKiln(this.owner, host)

    await visit(URL_226)

    const frame = new PrFrameHarness(ember())
    await frame.problem.should.equal('The account joegaudet cannot read this pull request.')
    await frame.offers.should.eql(['Use jg-review'])
    await a11yAuditChecked()
    await frame.press('Use jg-review')
    // jg-review gets the answer of each account.
    await frame.title.should.equal('Port the virtualizer test file')
    await value(prReads(host)).should.eql(['KilnPr joegaudet', 'KilnPr jg-review'])
    // The route holds the account (FR-25).
    await value(currentURL).should.equal(`${URL_226}?account=jg-review`)
  })

  test('with no other account, the problem has no offer and no "Try again"', async function () {
    await startKiln(this.owner, fakeHost().respond('KilnPr', notFound()))

    await visit(URL_226)

    const frame = new PrFrameHarness(ember())
    await frame.problem.should.equal('The account joegaudet cannot read this pull request.')
    await frame.offers.should.eql([])
    await value(() => frame.hasButton('Try again')).should.be.false()
    await a11yAuditChecked()
  })

  test('the route holds the account: a link with an account reads the pull request with it (FR-25)', async function () {
    const host = fakeHost(stack12Nodes(), ['joegaudet', 'jg-review'])
    await startKiln(this.owner, host)

    await visit(`${URL_226}?account=jg-review`)

    await new PrFrameHarness(ember()).title.should.equal('Port the virtualizer test file')
    await value(prReads(host)).should.eql(['KilnPr jg-review'])
  })

  test('the PWA offers Install Kiln on this repo', async function () {
    const host = withPrAnswers(
      new FakeHost({ capabilities: PWA, accounts: [{ login: 'joegaudet', source: 'app' }] })
        .respond('KilnList', listAnswer(stack12Nodes()))
        .respond('KilnRestack', restackAnswer())
        .respond('KilnLinks', linksAnswer()),
    ).respond('KilnPr', notFound())
    host.installUrl = async () => 'https://github.com/apps/kiln'
    await startKiln(this.owner, host)

    await visit('/pr/joegaudet/secret/1/conversation')

    const frame = new PrFrameHarness(ember())
    await frame.problem.should.equal('The account joegaudet cannot read this pull request.')
    await frame.linkOf('Install Kiln on this repo').should.equal('https://github.com/apps/kiln')
  })
})
