import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import {
  laddersAnswer,
  latticeDocs,
  latticePlanPage,
  linksAnswer,
  notebookLinks,
  notebookNodes,
  notebookPolish,
  pageAnswer,
  stack12Nodes,
  type FakeHost,
} from '@kiln/host'
import {
  AccountSwitchHarness,
  PlanPageHarness,
  ShellHarness,
  StickPlansHarness,
  StoryStickHarness,
} from '@kiln/test-support'
import {
  atWidth,
  callsOf,
  fakeHost,
  resetWidth,
  startKiln,
  withPolish,
} from 'kiln/tests/helpers/kiln'
import { HAR_HISTORY, HAR_LIVE, stack5Host } from 'kiln/stories/seed'
import type TeamHistoryService from 'kiln/services/team-history'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const NOTEBOOK = '/plan/joegaudet/ember-lattice/prd/2026-11-03-notebook-export-jobs'
const LATTICE = '/plan/joegaudet/ember-lattice/prd/2026-12-01-lattice-plan'
const HAR_PLAN = '/plan/joegaudet/harnessed/prd/2026-12-01-playwright-driver'

/** Gives the history and the Live issues of HAR to Kiln: the forecast needs them (Kiln Tracker FR-24, FR-25). */
const withHarHistory = (owner: Owner) =>
  (owner.lookup('service:team-history') as TeamHistoryService).use('HAR', HAR_HISTORY, HAR_LIVE)

/** Stack #12 and Stack #40, ember-lattice with the notebook plan, and a round on each of #401-#405. */
function notebookHost(nodes = [...stack12Nodes(), ...notebookNodes()]): FakeHost {
  const { tree, rest } = notebookPolish()
  const heads = nodes.map(node => node.headRefOid)
  const host = fakeHost(nodes)
    .respond('KilnLinks', linksAnswer({ 'joegaudet/ember-lattice': latticeDocs(notebookLinks()) }))
    .respond('KilnLadders', laddersAnswer(Object.fromEntries(heads.map(head => [head, tree]))))
  for (const [operation, answer] of rest) host.respond(operation, answer)
  return host
}

module('Acceptance | the Plan page (FR-19, NFR-8)', function () {
  module('the Plan page', function (hooks) {
    setupApplicationTest(hooks)

    test('the bar has the link Plans, with no flag (FR-19)', async function () {
      await startKiln(this.owner)
      await visit('/')
      const shell = new ShellHarness(ember())

      await shell.nav.should.eql(['Stacks', 'Review requests', 'Plans', 'Insights'])
      await shell.navCurrent.should.equal('Stacks')
      await a11yAuditChecked()
    })

    test('a PRD with 5 work items, opened from Plans, shows 5 work items, each with its pull requests and ladders (FR-19)', async function () {
      await startKiln(this.owner, notebookHost())
      await visit('/')
      const shell = new ShellHarness(ember())

      await shell.openNav('Plans')
      await value(currentURL).should.equal('/plans')
      await shell.navCurrent.should.equal('Plans')
      await new StickPlansHarness(ember()).open('Notebook export jobs')

      await value(currentURL).should.equal(NOTEBOOK)
      await shell.navCurrent.should.equal('Plans')
      const page = new PlanPageHarness(ember())
      await page.title.should.equal('Notebook export jobs')
      await page.items.should.eql([
        { title: 'WI-1 The export job', prs: ['#401'], ladders: 1 },
        { title: 'WI-2 The job queue', prs: ['#402'], ladders: 1 },
        { title: 'WI-3 The PDF writer', prs: ['#403'], ladders: 1 },
        { title: 'WI-4 The CSV writer', prs: ['#404'], ladders: 1 },
        { title: 'WI-5 The export dialog', prs: ['#405'], ladders: 1 },
      ])
      await a11yAuditChecked()
    })

    test('a work item with two pull requests shows both, and a pull request with no round shows no ladder (FR-19)', async function () {
      await startKiln(this.owner, withPolish(fakeHost()))
      await visit(LATTICE)
      const page = new PlanPageHarness(ember())

      await page.title.should.equal('Lattice plan')
      await page.items.should.eql([
        { title: 'WI-7 Add the virtual package', prs: ['#224'], ladders: 0 },
        { title: 'WI-8 Port the virtualizer tests', prs: ['#229', '#226'], ladders: 2 },
      ])
      await a11yAuditChecked()
    })

    test('a work item with no pull request says so (FR-19)', async function () {
      const nodes = notebookNodes().filter(node => node.number !== 405)
      await startKiln(this.owner, notebookHost(nodes))
      await visit(NOTEBOOK)
      const item = await new PlanPageHarness(ember()).item('WI-5')

      await item.prs.should.eql([])
      await item.empty.should.equal('No pull request')
      await a11yAuditChecked()
    })

    test('a pull request of a work item opens in the PR frame (FR-19)', async function () {
      await startKiln(this.owner, notebookHost())
      await visit(NOTEBOOK)

      await (await new PlanPageHarness(ember()).item('WI-3')).openPr()

      await value(currentURL).should.equal('/pr/joegaudet/ember-lattice/403/conversation')
      await a11yAuditChecked()
    })

    test('the requirements table shows each requirement of the PRD page with its work items and pull requests (FR-19)', async function () {
      const { host } = await startKiln(this.owner, withPolish(fakeHost()))
      await visit(LATTICE)
      const page = new PlanPageHarness(ember())

      await page.requirements.should.eql([
        'FR-1 The grid renders only the rows in view & a buffer. WI-7 #224 Ready to merge No rounds',
        'FR-3 The tests of the old virtualizer pass on the new one. WI-8 #229 To review #226 Approved 74 · stale, 1 open 81 · restacked, 1 open',
        'NFR-1 A scroll of 10,000 rows keeps 60 frames a second. WI-8 #229 To review #226 Approved 74 · stale, 1 open 81 · restacked, 1 open',
      ])
      await page.prdMessage.should.equal('')
      await value(() => callsOf(host)).should.contain('KilnPage joegaudet')
      await a11yAuditChecked()
    })

    test('the decisions show the ADRs of the pull requests and each decision of the PRD page (FR-19)', async function () {
      await startKiln(this.owner)
      await visit(LATTICE)

      await new PlanPageHarness(ember()).decisions.should.eql([
        'ADR-0003 Port the tests first In #226 and #229.',
        'DEC-2 Port the tests first Covers FR-3. In #226 and #229.',
      ])
      await a11yAuditChecked()
    })

    test('a PRD page that GitHub cut shows no requirements and no decisions of the page, and says so (FR-19)', async function () {
      const cut = { text: latticePlanPage().slice(0, 400), truncated: true as const }
      const page = 'joegaudet/ember-lattice:docs/prd/2026-12-01-lattice-plan/index.html'
      await startKiln(this.owner, fakeHost().respond('KilnPage', pageAnswer({ [page]: cut })))
      await visit(LATTICE)
      const plan = new PlanPageHarness(ember())

      await plan.prdMessage.should.equal('The PRD page is too large to read.')
      await plan.requirements.should.eql([])
      // The ADRs come from links.json, so they still show.
      await plan.decisions.should.eql(['ADR-0003 Port the tests first In #226 and #229.'])
      await plan.items.should.eql([
        { title: 'WI-7 Add the virtual package', prs: ['#224'], ladders: 0 },
        { title: 'WI-8 Port the virtualizer tests', prs: ['#229', '#226'], ladders: 0 },
      ])
      await a11yAuditChecked()
    })

    test('an account switch on the Plan page reads the PRD page again for the new account (FR-19)', async function () {
      const host = fakeHost(undefined, ['joegaudet', 'jg-review'])
      await startKiln(this.owner, host)
      await visit(LATTICE)

      await new AccountSwitchHarness(ember()).select('jg-review')

      await value(() => callsOf(host)).should.contain('KilnPage jg-review')
      await new PlanPageHarness(ember()).decisions.should.eql([
        'ADR-0003 Port the tests first In #226 and #229.',
        'DEC-2 Port the tests first Covers FR-3. In #226 and #229.',
      ])
      await a11yAuditChecked()
    })

    test('a plan that is not in the links of the repo says so (FR-19)', async function () {
      await startKiln(this.owner)
      await visit('/plan/joegaudet/ember-lattice/prd/2026-01-01-gone')
      const page = new PlanPageHarness(ember())

      await page.title.should.equal('prd/2026-01-01-gone')
      await page.message.should.equal(
        'The knowledge base of joegaudet/ember-lattice has no plan prd/2026-01-01-gone.',
      )
      await a11yAuditChecked()
    })
  })

  module('the forecast and the story stick of the Plan page (board Plan)', function (hooks) {
    setupApplicationTest(hooks)
    hooks.afterEach(() => resetWidth())

    test('the forecast says when what is left lands, from the runs of the tracker engine (FR-19, Kiln Tracker FR-24, FR-25)', async function () {
      withHarHistory(this.owner)
      await startKiln(this.owner, stack5Host())
      await visit(HAR_PLAN)
      const page = new PlanPageHarness(ember())

      await page.title.should.equal('Playwright driver')
      await page.meta.should.equal('9 FRs · 3 NFRs · 5 work items · epic HAR-58')
      await page.sections.should.eql([
        'Forecast',
        'Story stick',
        'Work items',
        'Requirements',
        'Polish ladders',
        'Decisions',
      ])
      await page.forecast.should.equal('What is left lands in 1 to 3 weeks, most likely 1.5.')
      await page.forecastNotes.should.eql([
        '2,000 seeded runs of the ranges, by blockers only. Build time 0.4 to 1.6 days for each point, most likely 0.8, from 28 Live issues of HAR. Ship time from merge to Live 1.1 to 4 days.',
        '22 of 28 Live issues of HAR landed inside their range (79%). The target is 80%, so the range hints get wider.',
      ])
      await page.chances.should.eql([
        'Within 1 week 10%',
        'Within 2 weeks 67%',
        'Within 3 weeks 90%',
      ])
      await page.runMarks.should.eql(['P10 13', 'Median 18', 'P90 28'])
      await page.runBins.should.equal(15)
      await page.driver.should.equal(
        'WI-3 sets the span in 100% of the runs: its range is 3 to 13 points. A smaller range for WI-3 makes the forecast shorter.',
      )
      await a11yAuditChecked()
    })

    test('a team with no history gets no forecast, and the page says why (FR-19, Kiln Tracker FR-24)', async function () {
      await startKiln(this.owner, stack5Host())
      await visit(HAR_PLAN)
      const page = new PlanPageHarness(ember())

      await page.forecast.should.equal('')
      await page.forecastNotes.should.eql([
        'Kiln has no history of HAR, so it gives no forecast. The story stick shows the points.',
      ])
      await page.chances.should.eql([])
      await a11yAuditChecked()
    })

    test('each work item card gives its points from the three estimates (FR-19)', async function () {
      withHarHistory(this.owner)
      await startKiln(this.owner, stack5Host())
      await visit(HAR_PLAN)

      await new PlanPageHarness(ember()).points.should.eql([
        '2 to 5 points, median 3',
        '3 to 8 points, median 5',
        '3 to 13 points, median 5',
        '2 to 8 points, median 3',
        '1 to 5 points, median 2',
      ])
      await a11yAuditChecked()
    })

    test('the story stick of the plan shows the selected bar with its estimates and the link to its issue, and clears it (FR-19, Kiln Tracker FR-7)', async function () {
      withHarHistory(this.owner)
      await startKiln(this.owner, stack5Host())
      await visit(`${HAR_PLAN}?item=WI-3`)
      const stick = new StoryStickHarness(ember())

      await stick.estimates.should.eql(['Minimum 3', 'Median 5', 'Maximum 13'])
      await stick.issueLink.should.equal('Open HAR-62')
      await stick.reasons.should.contain('WI-3 The Playwright driver')
      await stick.clearSelection()

      await value(currentURL).should.equal(HAR_PLAN)
      await stick.issueLink.should.equal('')
      await a11yAuditChecked()
    })

    test('What is left shows only the open work in the story stick of the plan (FR-19, Kiln Tracker FR-7)', async function () {
      withHarHistory(this.owner)
      await startKiln(this.owner, stack5Host())
      await visit(HAR_PLAN)
      const stick = new StoryStickHarness(ember())

      await stick.choose('What is left')

      await value(currentURL).should.equal(`${HAR_PLAN}?view=left`)
      await stick.choices.should.eql(['By blockers only', 'What is left'])
      await a11yAuditChecked()
    })

    test('the requirements table gives the state chip and the health of each pull request (board Plan)', async function () {
      withHarHistory(this.owner)
      await startKiln(this.owner, stack5Host())
      await visit(HAR_PLAN)

      await new PlanPageHarness(ember()).requirements.should.eql([
        'FR-1 The runner starts one browser for a suite and stops it when the suite ends. WI-1 #141 Ready to merge 86 · none open',
        'FR-2 A driver implements the one driver interface of the harness. WI-2 #142 Re-review 84 · stale, 1 open',
        'FR-3 A suite runs in Chromium, Firefox and WebKit with no change to its tests. WI-3 #144 To review 100 · none open',
        'FR-4 A failed test keeps its Playwright trace and a screenshot. WI-3 #144 To review 100 · none open',
        'FR-5 The driver interface has no Playwright type in it. WI-2 #142 Re-review 84 · stale, 1 open',
        'FR-6 The driver reads the browser, the viewport and the time limit from the suite. WI-3 #144 To review 100 · none open',
        'FR-7 Fixtures give each test a fresh page and a signed-in user. WI-4 #145 Draft No rounds',
        'FR-8 The guide shows a first suite with the driver in five steps. WI-5 No pull request No branch',
        'FR-9 The guide lists each option of the driver with its default. WI-5 No pull request No branch',
        'NFR-1 A suite of 200 tests starts its first test in 3 s or less. WI-1 #141 Ready to merge 86 · none open',
        'NFR-2 No two tests share a browser context. WI-3 #144 To review 100 · none open',
        'NFR-3 The fixtures add no runtime dependency to the harness. WI-4 #145 Draft No rounds',
      ])
      await a11yAuditChecked()
    })

    // The joined design: the crumbs end in the plan, the overline has the status of the PRD page,
    // its owner and its last update, and a paragraph says what the page shows.
    test('the head of the plan of Stack #5 has the crumbs, the status of the PRD and the intro (board Plan)', async function () {
      withHarHistory(this.owner)
      await startKiln(this.owner, stack5Host())
      await visit(HAR_PLAN)
      const page = new PlanPageHarness(ember())

      await page.crumbs.should.equal('Plans › joegaudet/harnessed › Playwright driver')
      await page.overline.should.equal(
        'Product requirements Approved Joe Gaudet · updated 2026-12-03',
      )
      await page.intro.should.equal(
        'The plan of Stack #5: when what is left lands, how the work items line up, and the pull request and polish ladder of each work item.',
      )
      await a11yAuditChecked()
    })

    test('each section of the plan of Stack #5 gives its note, with the counts of the plan (board Plan)', async function () {
      withHarHistory(this.owner)
      await startKiln(this.owner, stack5Host())
      await visit(HAR_PLAN)
      const page = new PlanPageHarness(ember())

      await page.notes.should.eql([
        'Lengths of time, not dates.',
        'Each one is one pull request. 4 of 5 have one.',
        '7 of 9 FRs and 3 of 3 NFRs have a pull request.',
        'One rung for each round. Each report is a page of the knowledge base.',
      ])
      await (await page.item('WI-5')).empty.should.equal('No pull request')
      await a11yAuditChecked()
    })

    test('the decisions of the plan of Stack #5 have the ADRs of its pull requests, and what each one covers (board Plan)', async function () {
      withHarHistory(this.owner)
      await startKiln(this.owner, stack5Host())
      await visit(HAR_PLAN)

      await new PlanPageHarness(ember()).decisions.should.eql([
        'ADR-0011 Drivers implement one interface In #142 and #144.',
        'DEC-1 Three browsers from the first release Covers FR-3.',
        'DEC-2 The runner owns the browser Covers FR-1, FR-2. In #141 and #142.',
      ])
      await a11yAuditChecked()
    })

    test('"Polish ladders of the plan" gives one row for each pull request of the plan (board Plan)', async function () {
      withHarHistory(this.owner)
      await startKiln(this.owner, stack5Host())
      await visit(HAR_PLAN)
      const page = new PlanPageHarness(ember())

      await page.sections.should.eql([
        'Forecast',
        'Story stick',
        'Work items',
        'Requirements',
        'Polish ladders',
        'Decisions',
      ])
      await page.polishLadders.should.eql([
        {
          name: 'WI-1 The runner, on its own',
          about: '#141 · level low · Up to date at 7d20b1e',
          health: '71 → 86 +15 None open',
        },
        {
          name: 'WI-2 The driver interface',
          about: '#142 · level medium · Stale: 2 commits after round 1',
          health: '79 → 84 +5 Stale · 1 open',
        },
        {
          name: 'WI-3 The Playwright driver',
          about: '#144 · level medium · Up to date at a1c9e02',
          health: '36 → 100 +64 None open',
        },
        { name: 'WI-4 The fixtures', about: '#145 · Draft', health: 'Not polished yet No rounds' },
      ])
      await a11yAuditChecked()
    })

    test('a work item card shows each pull request on one line, and opens its full ladder (board Plan)', async function () {
      withHarHistory(this.owner)
      await startKiln(this.owner, stack5Host())
      await visit(HAR_PLAN)
      const page = new PlanPageHarness(ember())
      const wi2 = await page.item('WI-2')

      await wi2.lines.should.eql(['#142 Re-review'])
      await wi2.ladderLines.should.eql(['84, stale since round 1'])
      await wi2.strips.should.equal(0)
      await (await page.item('WI-4')).ladderLines.should.eql(['No rounds yet'])
      await wi2.openLadder()

      await wi2.strips.should.equal(1)
      await a11yAuditChecked()
    })

    test('on a phone the Plan page keeps the forecast and the stick in one column (FR-19)', async function () {
      withHarHistory(this.owner)
      await startKiln(this.owner, stack5Host())
      await atWidth(390)
      await visit(HAR_PLAN)
      const page = new PlanPageHarness(ember())

      await page.forecast.should.equal('What is left lands in 1 to 3 weeks, most likely 1.5.')
      await page.chances.should.eql([
        'Within 1 week 10%',
        'Within 2 weeks 67%',
        'Within 3 weeks 90%',
      ])
      await a11yAuditChecked()
    })
  })
})
