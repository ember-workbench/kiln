import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, findAll, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import {
  FakeHost,
  insightStatesAnswer,
  laddersAnswer,
  linksAnswer,
  listAnswer,
  listNode,
  PWA,
  restackAnswer,
  stack12Nodes,
} from '@kiln/host'
import {
  AccountSwitchHarness,
  CoderInsightsHarness,
  StackListHarness,
  TreeHarness,
  SidebarHarness,
} from '@kiln/test-support'
import { atWidth, fakeHost, resetWidth, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'
import type PreferencesService from 'kiln/services/preferences'

const SCREEN = '/repo/joegaudet/ember-lattice/insights'

/** Stack #12, and the open insight pull request #250 of the listed group raw-colors-in-css. */
const withInsightPr = () => [
  ...stack12Nodes(),
  listNode({
    number: 250,
    title: 'Coder insights: A raw color in the CSS',
    headRefName: 'insights/raw-colors-in-css',
  }),
]

/** The desktop host, with this live state of #241, the recorded open pull request of links.json. */
const with241 = (state: 'OPEN' | 'CLOSED' | 'MERGED') =>
  fakeHost().respond('KilnInsightStates', insightStatesAnswer({ 241: state }))

module('Acceptance | the Coder insights screen (FR-23, FR-25, NFR-8)', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  test('links.json with 4 insights shows 4 groups, each with its kind, state, evidence, insight pull request and recurrence (FR-23)', async function () {
    await startKiln(this.owner)
    await visit(SCREEN)
    const screen = new CoderInsightsHarness(ember())

    await screen.overline.should.equal('joegaudet/ember-lattice · TEAM LAT')
    await screen.title.should.equal('Insights')
    // Only the group with 10 pull requests after its merge has the colour of a measured change.
    await value(() =>
      findAll('.kiln-insight-change-measured').map(change => change.textContent),
    ).should.eql(['−67%'])
    const rows = await screen.rows()
    await value(() =>
      rows.map(row => [row.title, row.kind, row.state, row.evidence.join(' '), row.pr]),
    ).should.eql([
      [
        'A raw color in the CSS',
        'Check',
        'Listed',
        '#205 #214 #221',
        'No pull request yet. The next run opens one.',
      ],
      ['A console.log stays in src', 'Check', 'Merged', '#212 #219 #223 #230', '#241'],
      ['A dialog does not return the focus', 'Guide', 'Measured', '#188 #195 #201 #226', '#210'],
      [
        'A test skips the a11y audit',
        'Rule',
        'Dismissed',
        '#190 #207 #218',
        'No pull request. The group is dismissed.',
      ],
    ])
    await value(() => rows[2]!.recurrence).should.eql({
      before: '3 of 10',
      after: '1 of 10',
      change: '−67%',
      note: 'Over 10 pull requests after #210.',
    })
    await a11yAuditChecked()
  })

  test('#241 merged, and links.json still says Open: the group shows Merged (FR-23)', async function () {
    await startKiln(this.owner, with241('MERGED'))
    await visit(SCREEN)
    const screen = new CoderInsightsHarness(ember())

    await screen.stateOf('A console.log stays in src').should.equal('Merged')
    await a11yAuditChecked()
  })

  test('#241 closed with no merge, and links.json still says Open: the group shows Dismissed (FR-23)', async function () {
    await startKiln(this.owner, with241('CLOSED'))
    await visit(SCREEN)

    await new CoderInsightsHarness(ember())
      .stateOf('A console.log stays in src')
      .should.equal('Dismissed')
    await a11yAuditChecked()
  })

  test('#241 is open and not in the list that shows: the group shows Open, not Merged (FR-23)', async function () {
    await startKiln(this.owner, with241('OPEN'))
    await visit(SCREEN)

    await new CoderInsightsHarness(ember())
      .stateOf('A console.log stays in src')
      .should.equal('Open')
    await a11yAuditChecked()
  })

  test('the read of the live state fails: the group keeps the recorded Open (FR-23)', async function () {
    await startKiln(
      this.owner,
      fakeHost().respond('KilnInsightStates', new Error('GitHub is not available')),
    )
    await visit(SCREEN)

    await new CoderInsightsHarness(ember())
      .stateOf('A console.log stays in src')
      .should.equal('Open')
    await a11yAuditChecked()
  })

  test('the user selects another account on the screen: the screen keeps the groups of the repo (FR-23)', async function () {
    const host = fakeHost(stack12Nodes(), ['joegaudet', 'jg-review']).respond(
      'KilnList',
      listAnswer([listNode({ number: 7, repository: { nameWithOwner: 'joegaudet/other' } })], {
        login: 'jg-review',
      }),
      'jg-review',
    )
    await startKiln(this.owner, host)
    await visit(SCREEN)

    await new SidebarHarness(ember()).openAccount()
    await new AccountSwitchHarness(ember()).select('jg-review')

    const screen = new CoderInsightsHarness(ember())
    await screen.message.should.equal('')
    await screen.groups.count.should.equal(4)
    await screen.stateOf('A console.log stays in src').should.equal('Merged')
    await a11yAuditChecked()
  })

  test('an open insight pull request of the list shows its group as Open (FR-23)', async function () {
    await startKiln(this.owner, fakeHost(withInsightPr()))
    await visit(SCREEN)
    const screen = new CoderInsightsHarness(ember())

    await screen.stateOf('A raw color in the CSS').should.equal('Open')
    await a11yAuditChecked()
  })

  test('the PWA says "Run Coder insights in the Kiln desktop app" in the place of the Run button (FR-23)', async function () {
    await startKiln(
      this.owner,
      new FakeHost({ capabilities: PWA, accounts: [{ login: 'joegaudet', source: 'app' }] })
        .respond('KilnList', listAnswer(stack12Nodes()))
        .respond('KilnRestack', restackAnswer())
        .respond('KilnLinks', linksAnswer())
        .respond('KilnLadders', laddersAnswer())
        .respond('KilnInsightStates', insightStatesAnswer({ 241: 'MERGED' })),
    )
    await visit(SCREEN)
    const screen = new CoderInsightsHarness(ember())

    await screen.runNote.should.equal('Run Coder insights in the Kiln desktop app')
    await a11yAuditChecked()
  })

  test('the desktop app shows no PWA note in the place of the Run button (FR-23)', async function () {
    await startKiln(this.owner)
    await visit(SCREEN)

    await new CoderInsightsHarness(ember()).runNote.should.equal('')
    await a11yAuditChecked()
  })

  test('a repo with a new insight pull request has the badge "1 insight", and it links to the screen (FR-25)', async function () {
    await startKiln(this.owner, fakeHost(withInsightPr()))
    await visit('/?view=cards')
    const list = new StackListHarness(ember())

    // TP-11: the repo has one header for Stack #12 and #250, and the header has the badge.
    await list.insightBadges.should.eql(['1 insight'])
    await list.openInsights()
    await value(currentURL).should.equal(SCREEN)
    await a11yAuditChecked()
  })

  test('the Tree shows the badge on the repo row (FR-25)', async function () {
    await startKiln(this.owner, fakeHost(withInsightPr()))
    await visit('/')

    await new StackListHarness(ember()).insightBadges.should.eql(['1 insight'])
    await a11yAuditChecked()
  })

  test('on a phone, the repo row of the Tree with the badge holds its text (FR-25, NFR-8)', async function () {
    await startKiln(this.owner, fakeHost(withInsightPr()))
    await visit('/')
    await atWidth(390)
    const tree = new TreeHarness(ember())

    await new StackListHarness(ember()).insightBadges.should.eql(['1 insight'])
    await value(() => tree.overflowingRows()).should.eql([])
    await value(() => tree.cutLines()).should.eql([])
    await a11yAuditChecked()
  })

  test('in the Tree, Tab reaches the badge link of the repo row, and the link opens the screen (FR-25, NFR-8)', async function () {
    await startKiln(this.owner, fakeHost(withInsightPr()))
    await visit('/')
    const list = new StackListHarness(ember())

    // Enter on a repo row expands or collapses it in Lattice, so the badge link is a tab stop.
    await list.insightLinksInTabOrder.should.eql([true])
    await list.openInsights()
    await value(currentURL).should.equal(SCREEN)
    await a11yAuditChecked()
  })

  test('the user saw #250, and #251 is new since the last visit: the repo has the badge "1 insight" (FR-25)', async function () {
    const nodes = [
      ...withInsightPr(),
      listNode({
        number: 251,
        title: 'Coder insights: A TODO stays in the tests',
        headRefName: 'insights/todo-in-tests',
      }),
    ]
    await startKiln(this.owner, fakeHost(nodes))
    ;(this.owner.lookup('service:preferences') as PreferencesService).markInsightsSeen([
      'https://github.com/joegaudet/ember-lattice/pull/250',
    ])
    await visit('/')

    await new StackListHarness(ember()).insightBadges.should.eql(['1 insight'])
    await a11yAuditChecked()
  })

  test('after the user opens the screen, the repo has no badge (FR-25)', async function () {
    await startKiln(this.owner, fakeHost(withInsightPr()))
    await visit(SCREEN)
    await visit('/?view=cards')
    const list = new StackListHarness(ember())

    await list.insightBadges.should.eql([])
    await list.insightLinks.should.eql(['Coder insights'])
    await a11yAuditChecked()
  })

  test('a repo with no insight group has no Coder insights link', async function () {
    const other = listNode({ number: 7, repository: { nameWithOwner: 'joegaudet/other' } })
    await startKiln(this.owner, fakeHost([other]))
    await visit('/?view=cards')

    await new StackListHarness(ember()).insightLinks.should.eql([])
    await a11yAuditChecked()
  })
})
