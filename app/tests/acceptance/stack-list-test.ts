import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import { GridHarness } from '@ember-lattice/test-support'
import { listNode, stack12Nodes } from '@kiln/host'
import type { ListNode } from '@kiln/github'
import { StackListHarness } from '@kiln/test-support'
import { callsOf, fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

async function useHost(owner: Owner, nodes?: ListNode[]) {
  return (await startKiln(owner, fakeHost(nodes))).host
}

const tree = () => GridHarness.named(ember(), 'Created pull requests', [], 'treegrid')

module('Acceptance | the stack list', function (hooks) {
  setupApplicationTest(hooks)

  test('the Tree view shows stack #12 top first, with the name of its plan (FR-5, FR-6)', async function () {
    const fake = await useHost(this.owner)

    await visit('/')

    const list = new StackListHarness(ember())
    await list.shownView.should.equal('tree')
    await list.selectedView.should.equal('Tree')
    // Board Stacks: the group, then the pull requests top first. The sidebar names the repo.
    await tree().rowCount.should.equal(5)
    await tree().cell(0, 'pr').text.should.contain('Lattice plan')
    await tree().cell(0, 'pr').text.should.contain('ember-lattice, stack #12 into main')
    await tree().cell(1, 'pr').text.should.contain('#231')
    await tree().cell(4, 'pr').text.should.contain('#224')
    await tree().cell(1, 'pr').level.should.equal(2)
    await tree().cell(0, 'pr').isExpanded.should.be.true()
    await tree().cell(2, 'review').text.should.contain('Review required')
    await tree().cell(2, 'checks').text.should.contain('Checks fail')
    await tree().cell(3, 'restack').text.should.contain('Needs restack')
    // The state is after the title, and Ready is the normal state: it has no word.
    await tree().cell(1, 'pr').text.should.contain('Draft')
    await tree().cell(4, 'pr').text.should.not.contain('Ready')
    await a11yAuditChecked()
    // One account, four queries: the list, the restack need, the links and the ladders. This reads
    // the fake.
    await value(() => callsOf(fake)).should.eql([
      'KilnList joegaudet',
      'KilnFirstList joegaudet',
      'KilnRestack joegaudet',
      'KilnLinks joegaudet',
      'KilnLadders joegaudet',
    ])
  })

  test('Cards shows the same groups, puts the view in the URL, and keeps the focus on the switch (FR-6)', async function () {
    await useHost(this.owner)
    await visit('/')
    const list = new StackListHarness(ember())

    await list.selectView('Cards')

    await list.shownView.should.equal('cards')
    await list.selectedView.should.equal('Cards')
    await list.focusedView.should.equal('Cards')
    await list.cards.count.should.equal(1)
    await list.cards.label.should.equal('Lattice plan')
    await list.cards.place.should.equal('ember-lattice, stack #12 into main')
    await list.cards.mergeLine.should.equal('Ready to merge: #224')
    await list.cards.numbers.should.eql(['#231', '#229', '#226', '#224'])
    await list.cards.head(229).should.equal('To review 1 failing +10 −2 joegaudet · 4 h ago')
    // The router state, not the page.
    await value(currentURL).should.equal('/?view=cards')
    await a11yAuditChecked()
  })

  test('a refresh keeps a group that the user collapsed collapsed (FR-6)', async function () {
    await useHost(this.owner)
    await visit('/')

    await tree().cell(0, 'pr').toggleGroup()
    await tree().cell(0, 'pr').isExpanded.should.be.false()
    await new StackListHarness(ember()).refresh()

    await tree().cell(0, 'pr').isExpanded.should.be.false()
    await tree().rowCount.should.equal(1)
  })

  test('a link with the view graph opens the Graph view (FR-6)', async function () {
    await useHost(this.owner)

    await visit('/?view=graph')

    const list = new StackListHarness(ember())
    await list.shownView.should.equal('graph')
    await list.selectedView.should.equal('Graph')
    await list.lanes.label.should.equal('Lattice plan')
    await list.lanes.numbers.should.eql(['#231', '#229', '#226', '#224'])
    await list.lanes.nodeCount.should.equal(4)
    await list.lanes.signals(226).should.eql(['Approved', 'Checks pass', 'Needs restack', 'Ready'])
    await a11yAuditChecked()
  })

  test('board Graph A: the colour of each node is the next step, and the key names it (TP-12)', async function () {
    await useHost(this.owner)

    await visit('/?view=graph')

    const list = new StackListHarness(ember())
    await list.lanes.nodes.should.eql(['wait', 'fail', 'restack', 'ready'])
    await list.lanes.trunk.should.equal('main')
    await list.graphKey.should.eql([
      'Ready to merge',
      'Waiting for review',
      'Blocked',
      'Needs a restack',
    ])
    // The line under the title is the branch and the issue, as in the Tree: no chips.
    await list.lanes.meta(229).should.equal('virtual/measure, LAT-42')
    await list.lanes.chips(229).should.eql([])
    await a11yAuditChecked()
  })

  test('a list with no stack data shows branch chains and the notice (FR-5)', async function () {
    const nodes = stack12Nodes().map(node => ({ ...node, stack: undefined, stackEntry: undefined }))
    await useHost(this.owner, nodes)

    await visit('/?view=cards')

    const list = new StackListHarness(ember())
    await list.notice.should.equal('GitHub sent no stack data. The groups come from the branches.')
    // The name of the plan leads, also when the group is a chain of branches (finding 10).
    await list.cards.label.should.equal('Lattice plan')
    await a11yAuditChecked()
  })

  test('a pull request that Kiln cannot read is left out, and the notice counts it (rebuild WI-6)', async function () {
    const bad = { ...listNode({ number: 300 }), headRefName: 7 } as unknown as ListNode
    await useHost(this.owner, [...stack12Nodes(), bad])

    await visit('/?view=cards')

    const list = new StackListHarness(ember())
    await list.notice.should.equal('Kiln could not read 1 pull request of this list.')
    await list.cards.label.should.equal('Lattice plan')
    await a11yAuditChecked()
  })

  test('a single pull request is one row under its repo, with no group row', async function () {
    await useHost(this.owner, [listNode({ number: 7, title: 'Fix the docs' })])

    await visit('/')

    await tree().rowCount.should.equal(2)
    await tree().cell(1, 'pr').text.should.contain('Fix the docs')
    await tree().cell(1, 'pr').level.should.equal(2)
    await a11yAuditChecked()
  })

  test('a single pull request in the Cards view has no rail foot: it is not a stack (board Main)', async function () {
    await useHost(this.owner, [listNode({ number: 7, title: 'Fix the docs' })])

    await visit('/?view=cards')

    const cards = new StackListHarness(ember()).cards
    await cards.railFoot.should.equal('')
    await cards.head(7).should.equal('Ready to merge 4 checks +10 −2 joegaudet · 4 h ago')
    await a11yAuditChecked()
  })

  test('an empty list says so', async function () {
    await useHost(this.owner, [])

    await visit('/')

    const list = new StackListHarness(ember())
    await list.emptyText.should.contain('You have no open pull requests')
    await a11yAuditChecked()
  })
})
