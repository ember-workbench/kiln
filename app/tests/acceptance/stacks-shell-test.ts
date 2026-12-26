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
import { cssColor } from 'kiln/tests/helpers/livery'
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

  test('the toolbar has the title, the count, the view switch and Refresh, and no time or points', async function () {
    await startDemo(this.owner)
    await visit('/')

    const shell = new ShellHarness(ember())
    const list = new StackListHarness(ember())
    await shell.toolbar.should.equal('Stacks 11 pull requests Tree Cards Graph Refresh')
    await list.hasViewSwitch.should.be.true()
    await list.selectedView.should.equal('Tree')
    await a11yAuditChecked()
  })

  // Finding 10 of the app polish: the name of the plan leads, then the repo and the number.
  test('the Tree has a row for each group with the name of its plan first, then its pull requests', async function () {
    await startDemo(this.owner)
    await visit('/')

    const rows = await new TreeHarness(ember()).rows()
    await value(() => rows.slice(0, 3)).should.eql([
      'Lattice plan ember-lattice, stack #12 into main',
      'Add row pinning to the virtualizer Draft #231, LAT-42, 4 of 4',
      'Measure rows with ResizeObserver #229, LAT-42, 3 of 4',
    ])
    await value(() => rows.filter(row => / into |^Not in/.test(row))).should.eql([
      'Lattice plan ember-lattice, stack #12 into main',
      'Kiln three-pane workspace and white label kiln, stack #3 into main',
      'Playwright driver harnessed, stack #5 into main',
      'Not in a stack harnessed Coder insights 1 insight',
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

  // Finding 3: the titles had 193 px and wrapped to three lines, and six of 11 rows fitted.
  test('at 1440 px each row is 52 px and its line, each title is one line, and the 11 pull requests fit', async function () {
    await startDemo(this.owner)
    await visit('/')
    await atWidth(1440)
    const tree = new TreeHarness(ember())

    await value(async () => (await tree.rowSizes()).length).should.equal(11)
    await value(async () => (await tree.rowSizes()).map(row => row.height)).should.eql(
      Array<number>(11).fill(53),
    )
    await value(async () => (await tree.rowSizes()).map(row => row.lines)).should.eql(
      Array<number>(11).fill(1),
    )
    // 338 px, and 323 px when the window is low and the list has a scroll bar. It was 193 px.
    await value(async () =>
      Math.min(...(await tree.rowSizes()).map(row => row.title)),
    ).should.be.above(320)
    await value(() => tree.cutLines()).should.eql([])
    // The Tree scrolls in itself, so the page is as high as the window and does not scroll too.
    await new ShellHarness(ember()).mainHeight.should.equal(window.innerHeight)
    // The headless window is 900 px high.
    if (window.innerHeight >= 880) await value(() => tree.wholeRows()).should.equal(11)
  })

  // Finding 5: "Up to date" and "Checks pass" looked as loud as "Checks fail".
  test('a normal state is grey, and only a state that asks for work has a colour and weight', async function () {
    await startDemo(this.owner)
    await visit('/')
    const looks = await new TreeHarness(ember()).signalLooks()
    const grey = `${cssColor('#57534e')} 400`
    const red = `${cssColor('#b91c1c')} 500`

    for (const word of ['Approved', 'Checks pass', 'Checks run', 'Up to date'])
      await value(() => looks[word]).should.equal(grey)
    for (const word of ['Checks fail', 'Changes requested'])
      await value(() => looks[word]).should.equal(red)
    await value(() => looks['Review required']).should.equal(`${cssColor('#1c1917')} 400`)
    await value(() => looks['Needs restack']).should.match(/ 500$/)
    await value(() => looks['Needs restack'] !== grey).should.be.true()
  })

  test('the rail of each row has the node of its next step', async function () {
    await startDemo(this.owner)
    await visit('/')

    await value(async () => (await new TreeHarness(ember()).rail()).slice(0, 4)).should.eql([
      'wait',
      'fail',
      'restack',
      'ready',
    ])
  })

  // Finding 6: the next step said "Merge #224" with no button.
  test('the panel has the Merge button of the next step, the one filled button of the page, and it merges', async function () {
    await startDemo(this.owner)
    await visit('/')
    const inspector = new StackInspectorHarness(ember())
    const shell = new ShellHarness(ember())

    await inspector.mergeLabel.should.equal('Merge #224')
    await value(() => shell.filledButtons()).should.eql(['Merge #224'])

    await inspector.merge()

    await inspector.drawing.should.eql(['#231 Draft', '#229 Checks fail', '#226 Needs restack'])
    await inspector.mergeLabel.should.equal('')
    await inspector.nextStep.should.not.contain('#224')
    await a11yAuditChecked()
  })

  test('the panel shows Stack #12: its name, its drawing, the next step and the plan', async function () {
    await startDemo(this.owner)
    await visit('/')

    const inspector = new StackInspectorHarness(ember())
    await new ShellHarness(ember()).inspectorLabel.should.equal('Inspector')
    await inspector.title.should.equal('Lattice plan')
    await inspector.place.should.equal('#12')
    await inspector.drawing.should.eql([
      '#231 Draft',
      '#229 Checks fail',
      '#226 Restack next',
      '#224 Ready to merge',
    ])
    await inspector.drawingBase.should.equal('main')
    await inspector.nextStep.should.equal(
      'Merge #224, then restack #226 on main. #229 waits for a fix to its checks.',
    )
    await inspector.plan.should.equal(
      'Plan Lattice plan Work items WI-7, WI-8 Issues LAT-41, LAT-42',
    )
    // The row of the pull request that the panel says to merge is selected.
    await new TreeHarness(ember()).selectedRow.should.match(/^Add the virtual package #224/)
    await a11yAuditChecked()

    await inspector.openPlan()

    await value(currentURL).should.match(/^\/plan\/joegaudet\/ember-lattice\//)
  })

  test('a click on a row of another stack shows that stack in the inspector, and tints the row', async function () {
    await startDemo(this.owner)
    await visit('/')
    const tree = new TreeHarness(ember())

    await tree.select('Show the plan in the inspector')

    await tree.selectedRow.should.match(/^Show the plan in the inspector/)
    await new StackInspectorHarness(ember()).title.should.equal(
      'Kiln three-pane workspace and white label',
    )
    await value(currentURL).should.equal('/')
    await a11yAuditChecked()

    await tree.select('Playwright driver harnessed')

    await tree.selectedRow.should.match(/^Playwright driver harnessed, stack #5/)
    await new StackInspectorHarness(ember()).title.should.equal('Playwright driver')
  })

  for (const [list, title] of [
    ['inbox', 'Inbox'],
    ['review-requests', 'Review requests'],
  ] as const) {
    test(`${title} has the layout of board Stacks with no view switch (DEC-4)`, async function () {
      await startDemo(this.owner)
      await visit(`/?list=${list}`)

      const shell = new ShellHarness(ember())
      await shell.toolbar.should.match(new RegExp(`^${title} \\d pull requests Refresh$`))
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
          row => /(?<!stack )#(\d+),/.exec(row)?.[1] ?? [],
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
    await inspector.title.should.equal('Lattice plan')

    await tree.select('Not in a stack')

    await inspector.title.should.equal('Not in a stack')
    await inspector.place.should.equal('solo')
    await inspector.drawing.should.eql(['#7 Ready to merge', '#8 Ready to merge'])
    await inspector.drawingBase.should.equal('')
    await tree.selectedRow.should.contain('solo')
    await a11yAuditChecked()
  })
})
