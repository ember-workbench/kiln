import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import { DiffView } from '@kiln/pr'
import { TimelineHarness } from '@ember-lattice/test-support'
import {
  AccountMenuHarness,
  CyclesHarness,
  DemoNoticeHarness,
  IssuesHarness,
  OperateHarness,
  PlanPageHarness,
  ShellHarness,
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
    const notice = new DemoNoticeHarness(ember())
    await notice.title.should.equal('This is a demo of Kiln')
    await notice.description.should.equal(
      'It shows the recorded pull requests of one stack, and a plan with sample estimates. It does not call GitHub.',
    )
    await notice.appUrl.should.equal('../app/')
    await notice.siteUrl.should.equal('../')
    await value(() => callsOf(demo.host)).should.eql(LIST_CALLS)
    await a11yAuditChecked()
  })

  // The demo opens on board Main: the stack page of Stack #5. The app keeps its list.
  test('the demo opens on the stack page of Stack #5, with the notice of the demo', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/')

    await value(currentURL).should.equal('/stack/joegaudet/harnessed/5')
    await new StackPageHarness(ember()).title.should.equal('Playwright driver')
    await new DemoNoticeHarness(ember()).title.should.equal('This is a demo of Kiln')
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

  // The bar of the joined design (board Bar): the nav with the count of the review requests, the
  // repo, the search and the account.
  test('the bar of the demo has the nav of the joined design, the repo, the search and the account', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/')
    const shell = new ShellHarness(ember())

    await shell.nav.should.eql([
      'Stacks',
      'Review requests 2',
      'Plans',
      'Issues',
      'Insights',
      'Operate',
    ])
    await shell.navCurrent.should.equal('Stacks')
    await shell.repo.should.equal('joegaudet/harnessed')
    await shell.searchLabel.should.equal('Search pull requests, plans and pages')
    await new AccountMenuHarness(ember()).login.should.equal('joegaudet')
    await a11yAuditChecked()
  })

  test('the demo opens Issues, Insights and Operate from the bar', async function () {
    await hostOf(this.owner).startDemo(siteDemo())
    await visit('/')
    const shell = new ShellHarness(ember())

    await shell.openNav('Issues')
    await value(currentURL).should.equal('/issues')
    await new IssuesHarness(ember()).should.not.be.absent()

    await shell.openNav('Insights')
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

  // The joined design: the story stick is on the Plan page.
  test('the demo turns the story stick on, and draws the plan of Stack #5', async function () {
    const demo = siteDemo()
    await hostOf(this.owner).startDemo(demo)
    await visit('/stick')

    await new StickPlansHarness(ember()).open('Playwright driver')

    await new StoryStickHarness(ember()).stats.should.eql([
      'Span 13 to 28 points, median 18',
      'The medians alone 16 points',
      'Work 18 points · done 3 · left 15',
    ])
    await TimelineHarness.named(
      ember(),
      'The story stick of Playwright driver',
    ).barCount.should.equal(5)
    await a11yAuditChecked()
    // The stick reads the links that the list read.
    await value(() => callsOf(demo.host)).should.eql(LIST_CALLS)
  })

  // The site shows the demo in a frame of about 340 CSS px on a phone.
  for (const width of [340, 390, 1280]) {
    test(`at ${width} CSS px, the text of the notice does not go under its links`, async function () {
      await hostOf(this.owner).startDemo(siteDemo())
      await visit('/')
      await atWidth(width)

      await new DemoNoticeHarness(ember()).textUnderLinks.should.be.false()
    })
  }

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

  test('the app shows no demo notice', async function () {
    await startKiln(this.owner)
    await visit('/')

    await new StackListHarness(ember()).should.not.be.absent()
    await new DemoNoticeHarness(ember()).should.be.absent()
  })
})
