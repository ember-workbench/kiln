import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import {
  ShellHarness,
  StackInspectorHarness,
  StackListHarness,
  TreeHarness,
} from '@kiln/test-support'
import { listNode, stack12Nodes } from '@kiln/host'
import { atWidth, fakeHost, resetWidth, startKiln } from 'kiln/tests/helpers/kiln'
import type HostService from 'kiln/services/host'
import { siteDemo } from 'kiln/stories/seed'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const startDemo = (owner: Owner) =>
  (owner.lookup('service:host') as HostService).startDemo(siteDemo())

// Board Stacks: the list in the centre of the three panes, and the summary of the selected stack
// in the inspector. Inbox and Review requests have the same layout with no view switch (DEC-4).
module('Acceptance | the Stacks list in the three panes (board Stacks)', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  test('the toolbar has the title, the view switch and Refresh, and no time or points', async function () {
    await startDemo(this.owner)
    await visit('/')

    const shell = new ShellHarness(ember())
    const list = new StackListHarness(ember())
    await shell.toolbar.should.equal('Stacks Tree Cards Graph Refresh')
    await list.hasViewSwitch.should.be.true()
    await list.selectedView.should.equal('Tree')
    await a11yAuditChecked()
  })

  test('the Tree is the grouped table of the board: a stack row, then its pull requests', async function () {
    await startDemo(this.owner)
    await visit('/')

    const rows = await new TreeHarness(ember()).rows()
    // Board Stacks: plain text, with the issue and the work items of each pull request. TP-11:
    // each pull request of the demo names an issue, so #231 has LAT-42, not the "No issue" of
    // the board.
    await value(() => rows.slice(0, 3)).should.eql([
      'Stack #12 · 4 pull requests into main · Ready to merge: #224 · Plan: Lattice plan, WI-7, WI-8',
      '4/4 Add row pinning to the virtualizer #231 · virtual/pinning · LAT-42 · WI-8',
      '3/4 Measure rows with ResizeObserver #229 · virtual/measure · LAT-42 · WI-8',
    ])
    await a11yAuditChecked()
  })

  // The four signals have a fixed width of 565 px. In a centre that is not wider, the title had 0 px.
  for (const width of [1024, 1200, 1440])
    test(`at ${width} px, the title of each pull request in the Tree keeps its room`, async function () {
      await startDemo(this.owner)
      await visit('/')
      await atWidth(width)

      await new TreeHarness(ember()).smallestTitle.should.be.above(100)
      await a11yAuditChecked()
    })

  test('after the stack page read the failed checks, the next step names them (board Stacks)', async function () {
    await startDemo(this.owner)
    // The stack page reads the failed checks of #229 with its PR query.
    await visit('/stack/joegaudet/ember-lattice/12')
    await visit('/')

    await new StackInspectorHarness(ember()).nextStep.should.equal(
      'Merge #224, then restack #226 on main. #229 waits for a fix to test (chrome).',
    )
    await a11yAuditChecked()
  })

  test('the inspector shows the summary of Stack #12: the numbers, the next step and the plan', async function () {
    await startDemo(this.owner)
    await visit('/')

    const inspector = new StackInspectorHarness(ember())
    await new ShellHarness(ember()).inspectorLabel.should.equal('Inspector')
    await inspector.title.should.equal('Stack #12')
    await inspector.numbers.should.eql(['1 ready', '1 failing', '1 to restack'])
    await inspector.nextStep.should.equal(
      'Merge #224, then restack #226 on main. #229 waits for a fix to its checks.',
    )
    await inspector.plan.should.equal('Lattice plan · WI-7, WI-8 · LAT-41, LAT-42')
    // Board Stacks: the row of #229, the current pull request of the demo, is selected.
    await new TreeHarness(ember()).selectedRow.should.match(
      /^3\/4 Measure rows with ResizeObserver/,
    )
    await a11yAuditChecked()

    await inspector.openPlan()

    await value(currentURL).should.match(/^\/plan\/joegaudet\/ember-lattice\//)
  })

  test('a click on a row of another stack shows that stack in the inspector, and tints the row', async function () {
    await startDemo(this.owner)
    await visit('/')
    const tree = new TreeHarness(ember())

    await tree.select('2/2 Show the plan in the inspector')

    await tree.selectedRow.should.match(/^2\/2 Show the plan in the inspector/)
    await new StackInspectorHarness(ember()).title.should.equal('Stack #3')
    await value(currentURL).should.equal('/')
    await a11yAuditChecked()

    await tree.select('Stack #5')

    await tree.selectedRow.should.match(/^Stack #5 /)
    await new StackInspectorHarness(ember()).title.should.equal('Stack #5')
  })

  for (const [list, title] of [
    ['inbox', 'Inbox'],
    ['review-requests', 'Review requests'],
  ] as const) {
    test(`${title} has the layout of board Stacks with no view switch (DEC-4)`, async function () {
      await startDemo(this.owner)
      await visit(`/?list=${list}`)

      const shell = new ShellHarness(ember())
      await shell.toolbar.should.equal(`${title} Refresh`)
      await new StackListHarness(ember()).hasViewSwitch.should.be.false()
      await new StackListHarness(ember()).shownView.should.equal('tree')
      await shell.inspectorLabel.should.equal('Inspector')
      await a11yAuditChecked()
    })
  }

  // The badges of the sidebar say 3 and 2. In the demo, each list shows that many pull requests.
  for (const [list, numbers] of [
    ['inbox', ['145', '144', '142']],
    ['review-requests', ['144', '142']],
  ] as const)
    test(`the demo list ${list} shows only its pull requests: ${numbers.join(', ')}`, async function () {
      await startDemo(this.owner)
      await visit(`/?list=${list}`)

      const pulls = async () =>
        (await new TreeHarness(ember()).rows()).flatMap(
          row => /(?<!Stack )#(\d+) ·/.exec(row)?.[1] ?? [],
        )
      await value(pulls).should.eql([...numbers])
      await a11yAuditChecked()
    })

  test('a click on a repo row shows the single pull requests of the repo in the inspector', async function () {
    const repository = { nameWithOwner: 'joegaudet/solo' }
    const single = (number: number) =>
      listNode({ number, repository, headRefName: `solo-${number}` })
    await startKiln(this.owner, fakeHost([...stack12Nodes(), single(7), single(8)]))
    await visit('/')
    const tree = new TreeHarness(ember())
    const inspector = new StackInspectorHarness(ember())
    await inspector.title.should.equal('Stack #12')

    await tree.select('joegaudet/solo')

    await inspector.title.should.equal('joegaudet/solo')
    await inspector.numbers.should.eql(['2 ready', '0 failing', '0 to restack'])
    await tree.selectedRow.should.contain('joegaudet/solo')
    await a11yAuditChecked()
  })
})
