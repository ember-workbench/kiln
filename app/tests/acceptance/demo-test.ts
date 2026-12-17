import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import { DiffView } from '@kiln/pr'
import { TimelineHarness } from '@ember-lattice/test-support'
import { DropdownMenuHarness } from '@ember-joinery/test-support'
import {
  AccountMenuContentHarness,
  CyclesHarness,
  FeatureHarness,
  InterviewsHarness,
  IssuesHarness,
  FlagInspectorHarness,
  OperateHarness,
  PlanPageHarness,
  PrFrameHarness,
  ShellHarness,
  SidebarHarness,
  SignInHarness,
  StackListHarness,
  StackPageHarness,
  StickPlansHarness,
  StoryStickHarness,
  TreeHarness,
} from '@kiln/test-support'
import type HostService from 'kiln/services/host'
import type PreferencesService from 'kiln/services/preferences'
import { siteDemo } from 'kiln/stories/seed'
import { atWidth, callsOf, resetWidth, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const hostOf = (owner: Owner) => owner.lookup('service:host') as HostService

/** The calls of the list of the demo: the list, and the commits after the last round of each ladder. */
const LIST_CALLS = [
  'KilnList joegaudet',
  'KilnRestack joegaudet',
  'KilnLinks joegaudet',
  'KilnLadders joegaudet',
  ...[
    ['a1c9e02', 144],
    ['c142a01', 142],
    ['7d20b1e', 141],
  ].map(
    ([round, n]) =>
      `GET /repos/joegaudet/harnessed/compare/${round}...${`${n}`.padStart(40, '0')}?per_page=1 joegaudet`,
  ),
]

// The demo of the site (`/kiln/demo/`): the page of the PWA on the recorded answers of the
// stories. demo/main.ts gives it as `window.kilnDemo`, and the host starts it in the place of the
// sign-in. It calls no network.
module('Acceptance | the demo of the site', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  // The demo shows the data set of the design canvas: Stack #5 of joegaudet/harnessed.
  test('the demo shows the recorded stack with no sign-in, and links to the app and the site', async function () {
    const demo = siteDemo()
    await hostOf(this.owner).startDemo(demo)
    await visit('/?view=cards')

    await value(() => new StackListHarness(ember()).chipsOf(144)).should.eql([
      'HAR-62',
      'WI-3',
      'ADR-0011',
    ])
    await new SignInHarness(ember()).should.be.absent()
    await value(() => callsOf(demo.host)).should.eql(LIST_CALLS)
    await a11yAuditChecked()
    // The boards have no banner: the account menu says that this is the demo, and links out.
    await new DropdownMenuHarness('account').open()
    const account = new AccountMenuContentHarness(ember())
    await account.demoNote.should.equal('This is a demo: recorded data, no calls to GitHub.')
    await account.linkUrl('Open Kiln').should.equal('../app/')
    await account.linkUrl('About Kiln').should.equal('../')
  })

  // The demo opens on board Main: the stack page of Stack #5. The app keeps its list.
  // DEC-3 of the three-pane plan: the demo opens on Stacks, and the tree of the sidebar has the
  // stacks of the boards first.
  test('the demo opens on Stacks, with the stacks of the boards in the tree', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/')

    await value(currentURL).should.equal('/')
    await new StackListHarness(ember()).should.not.be.absent()
    await new SidebarHarness(ember()).tree.should.eql([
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
      'joegaudet/harnessed 1 stack',
      'Stack #5 4 into main',
      '4/4 #145 Add the Playwright fixtures ◌',
      '3/4 #144 Add the Playwright driver ✓',
      '2/4 #142 Add the driver interface ✕',
      '1/4 #141 Extract the runner ✓',
      '#147 Coder insights: no console.log in src ✓',
    ])
    await a11yAuditChecked()
  })

  test('the Stacks list of the demo stays on the list', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/?list=created')

    await value(currentURL).should.equal('/?list=created')
    await new StackListHarness(ember()).should.not.be.absent()
  })

  // A stack row of the Tree has the one row height of the grid: its plan line must not wrap.
  test('at 1440 CSS px, each row of the Tree of the demo holds its text', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/?list=created')
    await atWidth(1440)

    await value(() => new TreeHarness(ember()).overflowingRows()).should.eql([])
    await a11yAuditChecked()
  })

  test('the demo gives the forecast of the plan from the history of the team HAR', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/plan/joegaudet/harnessed/prd/2026-12-01-playwright-driver')

    await new PlanPageHarness(ember()).forecast.should.equal(
      'What is left lands in 1 to 3 weeks, most likely 1.5.',
    )
    await a11yAuditChecked()
  })

  // Design A of the plan "Kiln, pared down": the demo has the interview of the fixtures, so the
  // site shows the flow of a feature with no desktop app and no agent.
  test('the demo starts an interview with Foreman from the sidebar', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/')
    await new ShellHarness(ember()).openNav('Interviews')
    const list = new InterviewsHarness(ember())
    await list.fillText('Virtual scroll for long lists')
    await list.start()

    await new FeatureHarness(ember()).steps.should.eql([
      '1 Idea (now)',
      '2 PRD (later)',
      '3 ADRs (later)',
      '4 Stack (later)',
    ])
    await new SidebarHarness(ember()).features.should.eql(['Virtual scroll for long lists Idea'])
  })

  // Board Sidebar: the nav with the counts, the Tracker group, the search and the account.
  test('the sidebar of the demo has the nav, the Tracker group, the search and the account', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/')
    const shell = new ShellHarness(ember())

    await shell.nav.should.eql([
      'Interviews',
      'Stacks',
      'Inbox 3',
      'Review requests 2',
      'Issues 9',
      'Story stick 38 d',
      'Operate 5 flags',
    ])
    await new SidebarHarness(ember()).trackerState.should.equal('HAR · Synced')
    await shell.navCurrent.should.equal('Stacks')
    await shell.searchLabel.should.equal('Search pull requests ⌘K')
    await new SidebarHarness(ember()).account.should.equal('joegaudet')
    await a11yAuditChecked()
  })

  test('the demo opens Issues and Operate from the sidebar, and Insights from its address', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/')
    const shell = new ShellHarness(ember())

    await shell.openNav('Issues')
    await value(currentURL).should.equal('/issues')
    await new IssuesHarness(ember()).should.not.be.absent()

    await visit('/insights/cycles')
    await value(currentURL).should.equal('/insights/cycles')
    const cycles = new CyclesHarness(ember())
    await cycles.scope.should.equal('Team HAR · the last 22 weeks')
    await cycles.tabs.should.eql(['Feature cycles', 'Coder insights 4'])
    await cycles.currentTab.should.equal('Feature cycles')

    await shell.openNav('Operate')
    await value(currentURL).should.equal('/operate')
    await new OperateHarness(ember()).empty.should.equal('')
    await a11yAuditChecked()
  })

  // Board Operate in the demo: the environments and the controls give the recorded answers.
  test('the demo switches the environment of Operate, and Step and Halt change the rollout', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/operate')
    const page = new OperateHarness(ember())
    const inspector = new FlagInspectorHarness(ember())

    await page.flags.should.contain('flag:checkout.v2')
    await inspector.steps.should.eql(['5% (done)', '25% (now)', '50% (next)', '100% (next)'])

    // The demo store (TP-9): each control goes on from the state that the one before it left.
    const entries = (await page.audit()).length
    await inspector.step()
    await inspector.steps.should.eql(['5% (done)', '25% (done)', '50% (now)', '100% (next)'])
    await value(async () => (await page.audit()).length).should.equal(entries + 1)

    await inspector.halt()
    await inspector.steps.should.contain('Halted at 50% (halted)')
    await inspector.controls.should.eql(['Start again at 5%'])
    await value(async () => (await page.audit()).length).should.equal(entries + 2)

    await inspector.restart()
    await inspector.steps.should.eql(['5% (now)', '25% (next)', '50% (next)', '100% (next)'])

    await page.chooseEnvironment('beta')
    await page.environment.should.equal('beta')
    await page.flags.should.have.length(5)
    await a11yAuditChecked()
  })

  test('in the demo, a second Step takes the rollout to 100%, and the flag is Live', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/operate')
    const inspector = new FlagInspectorHarness(ember())

    await inspector.step()
    await inspector.step()
    // At 100% the rollout is done: the flag is Live, with no steps and no controls.
    await inspector.state.should.equal('Live')
    await inspector.controls.should.eql([])
    await a11yAuditChecked()
  })

  // Board Sidebar: Review requests has two pull requests, and the tree keeps the three repos.
  test('in the demo, Review requests keeps the three repos in the sidebar tree', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/?list=review-requests')

    const tree = await new SidebarHarness(ember()).tree()
    for (const repo of ['joegaudet/ember-lattice', 'joegaudet/kiln', 'joegaudet/harnessed'])
      await value(() => tree.some(row => row.startsWith(repo))).should.be.true()
    // The Tracker group counts the plan of ember-lattice, which is in the tree, not in the list.
    await new ShellHarness(ember()).nav.should.contain('Story stick 38 d')
    await a11yAuditChecked()
  })

  // TP-9: Merge writes the demo store, and each screen that reads the list shows the change.
  test('in the demo, "Merge #224" merges the pull request, and the stack has 3 pull requests', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/stack/joegaudet/ember-lattice/12')

    await new StackPageHarness(ember()).merge()

    await new SidebarHarness(ember()).tree.should.include('Stack #12 3 into main')
    await new SidebarHarness(ember()).tree.should.include(
      '1/3 #226 Port the virtualizer test file ↻',
    )
    await visit('/pr/joegaudet/ember-lattice/224/conversation')
    await new PrFrameHarness(ember()).branches.should.contain('Merged')
    await a11yAuditChecked()
  })

  // The joined design: the story stick is on the Plan page.
  test('the demo turns the story stick on, and draws the plan of Stack #5', async function () {
    const demo = siteDemo()
    await hostOf(this.owner).startDemo(demo)
    await visit('/stick')

    await new StickPlansHarness(ember()).open('Playwright driver')

    await new StoryStickHarness(ember()).stats.should.eql([
      'Span 13 to 28 days, median 18',
      'The medians alone 16 days',
      'Work 18 days · done 3 · left 15',
    ])
    await TimelineHarness.named(
      ember(),
      'The story stick of Playwright driver',
    ).barCount.should.equal(5)
    await a11yAuditChecked()
    // The stick reads the links that the list read.
    await value(() => callsOf(demo.host)).should.eql(LIST_CALLS)
  })

  test('the demo is the PWA: it has the capabilities of the PWA build', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/')

    await value(() => hostOf(this.owner).host?.capabilities().build).should.equal('pwa')
  })

  test('the demo keeps the choices of the user in memory, apart from the app on the same origin', async function () {
    window.localStorage.removeItem('kiln.diff-view')
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/')
    const preferences = this.owner.lookup('service:preferences') as PreferencesService

    preferences.setDiffView(DiffView.Split)

    await value(() => preferences.diffView).should.equal(DiffView.Split)
    await value(() => window.localStorage.getItem('kiln.diff-view')).should.equal(null)
  })

  test('the account menu of the app has no note of the demo', async function () {
    await startKiln(this.owner)
    await visit('/')

    await new StackListHarness(ember()).should.not.be.absent()
    await new SidebarHarness(ember()).openAccount()
    await new AccountMenuContentHarness(ember()).demoNote.should.equal('')
  })
})
