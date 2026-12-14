import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { GridHarness } from '@ember-lattice/test-support'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { FakeClock, MemoryTeamSource } from '@kiln/host'
import { ActorKind, type TeamDoc } from '@kiln/tracker-docs'
import { HAR_NOW, harId, harTeam } from '@kiln/tracker-docs/testing'
import {
  EstimatesHarness,
  IssuePanelHarness,
  IssuesHarness,
  IssueStickHarness,
  PlanningHarness,
} from '@kiln/test-support'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const engine = yjsEngine({ now: () => HAR_NOW })
const ana = { actor: { kind: ActorKind.Person, id: 'ana' }, at: HAR_NOW - 1000 }

const flags = (forecast: boolean) => ({
  generatedAt: '2026-12-07T12:00:00Z',
  flags: Object.fromEntries(
    [
      ['tracker.issues', true],
      ['tracker.issue-stick', true],
      ['tracker.planning', true],
      ['tracker.forecast', forecast],
    ].map(([key, on]) => [key, { value: on, variation: on ? 'on' : 'off' }]),
  ),
})

/** The team HAR with the flag tracker.forecast on or off, at `url`. */
async function open(
  owner: Parameters<typeof startKiln>[0],
  url: string,
  { forecast = true, change = (_: TeamDoc) => {} } = {},
) {
  const doc = harTeam(engine)
  change(doc)
  const team = new MemoryTeamSource(doc.doc, 'joegaudet')
  const host = fakeHost().serve('GET', '/flags', 200, flags(forecast)).withTeam(team)
  await startKiln(owner, host, new FakeClock(HAR_NOW))
  await visit(url)
}

/** HAR with the older Live issues HAR-27 to HAR-31 in the project Reporter. */
const reporter = (doc: TeamDoc) => {
  for (const n of [27, 28, 29, 30, 31]) doc.set(harId(n), 'project', 'Reporter', ana)
}

const sizes = () => GridHarness.named(ember(), 'The build time and the ship time of each size')

// Forecasts, the range check and the insights of the estimates (Kiln Tracker WI-23, FR-24 to
// FR-26), behind the flag tracker.forecast.
module(
  'Acceptance | Forecasts, the range check and insights (Kiln Tracker WI-23)',
  function (hooks) {
    setupApplicationTest(hooks)

    test('with the flag off, Kiln shows the ranges in points only', async function () {
      await open(this.owner, '/issues', { forecast: false })
      const issues = new IssuesHarness(ember())
      await issues.glance.should.eql([
        'In flight 6 issues Medians 23 points. 1 issue waits in triage with no estimate.',
      ])
      await issues.open('HAR-62')
      await new IssuePanelHarness(ember()).hint.should.equal('')

      await visit('/issues/stick?project=Playwright%20driver')
      const stick = new IssueStickHarness(ember())
      await stick.forecast.should.eql([])
      await stick.chances.should.eql([])
      await stick.histogram.should.match(/^Histogram of the end of the plan in 2,000 runs\./)
      await a11yAuditChecked()
    })

    test('the issues show the ranges, the plan forecast and the hint of the board', async function () {
      await open(this.owner, '/issues')
      const issues = new IssuesHarness(ember())

      await issues.glance.should.eql([
        'In flight 6 issues Medians 23 points. 1 issue waits in triage with no estimate.',
        'Ranges 79% target 80% 22 of 28 Live issues landed inside their range, so the range hints get wider.',
        'Plan 1 to 2.5 weeks Playwright driver: 18 of 18 points are left, most likely 1.5 weeks.',
      ])
      await issues.open('HAR-62')
      await new IssuePanelHarness(ember()).hint.should.equal(
        '5-point issues of HAR took 2 to 8 days to merge, most likely 4 (13 Live issues). 10 of the 13 landed inside their range.',
      )
      await a11yAuditChecked()
    })

    test('a person who picks a median of 5 sees the build times of the 5-point issues (FR-25)', async function () {
      await open(this.owner, '/issues')
      await new IssuesHarness(ember()).open('HAR-67')
      const panel = new IssuePanelHarness(ember())
      await panel.hint.should.equal('Set an estimate to put this issue in the forecast.')

      await panel.startEstimate()
      await panel.setEstimate('Median', 5)
      await panel.hint.should.equal(
        '5-point issues of HAR took 2 to 8 days to merge, most likely 4 (13 Live issues). 10 of the 13 landed inside their range.',
      )
      await a11yAuditChecked()
    })

    test('the stick of a project gives the forecast in weeks', async function () {
      await open(this.owner, '/issues/stick?project=Playwright%20driver')

      await new IssueStickHarness(ember()).forecast.should.contain(
        'What is left lands in 1 to 2.5 weeks, most likely 1.5.',
      )
      await a11yAuditChecked()
    })

    test('the insights show the range check and the times of each size of the team', async function () {
      await open(this.owner, '/issues')
      await new IssuesHarness(ember()).openInsights()

      await value(currentURL).should.equal('/insights/estimates')
      const page = new EstimatesHarness(ember())
      await page.scope.should.equal('Team HAR · 28 Live issues')
      await page.check.should.equal(
        '22 of 28 Live issues of HAR landed inside their range: 79%. The target is 80%, so the range hints get wider. The maximum of a range is 4 times its minimum, as a median.',
      )
      await sizes().rowCount.should.equal(3)
      await sizes().cell(2, 'size').text.should.equal('5 points')
      await sizes().cell(2, 'live').text.should.equal('13')
      await sizes().cell(2, 'inside').text.should.equal('10 (77%)')
      await sizes().cell(2, 'over').text.should.equal('3')
      await sizes().cell(2, 'build').text.should.equal('2 to 8 days, most likely 4')
      await sizes().cell(2, 'ship').text.should.equal('2 days')
      await page.projects.should.eql([
        'Playwright driver 0 of 18 points done · 18 left · 5 issues',
        'Reporter No issues',
      ])
      await page.cycles.should.eql([
        'Cycle 3 21 of 21 points done · 0 left · 5 issues',
        'Cycle 4 0 of 18 points done · 18 left · 5 issues',
        'Cycle 5 No issues',
      ])
      await page.flow.should.eql([
        'Triage 1',
        'Backlog 0',
        'Todo 2',
        'In progress 1',
        'In review 3',
        'Merged 0',
        'In release 1',
        'Live 28',
      ])
      await a11yAuditChecked()
    })

    test('the insights of a project show the times of its Live issues', async function () {
      await open(this.owner, '/issues/planning', { change: reporter })
      const planning = new PlanningHarness(ember())
      await planning.openProject('Reporter')
      await planning.openInsights()

      await value(currentURL).should.equal('/insights/estimates?project=Reporter')
      const page = new EstimatesHarness(ember())
      await page.scope.should.equal('Project Reporter · 5 Live issues')
      await sizes().rowCount.should.be.greaterThan(0)
      await sizes().cell(0, 'ship').text.should.equal('2 days')
      await page.chooseScope('The whole team')
      await value(currentURL).should.equal('/insights/estimates')
      await a11yAuditChecked()
    })

    test('with the flag off, the insights of the estimates go to the issues', async function () {
      await open(this.owner, '/insights/estimates', { forecast: false })

      await value(currentURL).should.equal('/issues')
      await new IssuesHarness(ember()).hasInsightsLink.should.equal(false)
      await a11yAuditChecked()
    })
  },
)
