import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, find, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { GridHarness } from '@ember-lattice/test-support'
import { cyclesAnswer, type FakeHost } from '@kiln/host'
import { CyclesHarness, ShellHarness } from '@kiln/test-support'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const ON = {
  generatedAt: '2026-12-06T21:00:00Z',
  flags: { 'tracker.cycles': { value: true, variation: 'on' } },
}

/** A host with the Kiln server: the flag tracker.cycles, and the answer of GET /cycles. */
function cyclesHost(scenario?: 'running' | 'halted' | 'few'): FakeHost {
  return fakeHost()
    .serve('GET', '/flags', 200, ON)
    .serve('GET', '/cycles', 200, cyclesAnswer({ scenario }))
}

const grid = () => GridHarness.named(ember(), 'The 10 Live features most like it')

// The feature cycles (Kiln Tracker WI-32, FR-32 to FR-36), behind the flag tracker.cycles: the
// delivery metrics of the team, the feature now with its prediction, the check of the
// predictions and the cycles of the last 12 features, from each flag source.
module('Acceptance | Feature cycles (Kiln Tracker WI-32)', function (hooks) {
  setupApplicationTest(hooks)

  test('with the flag off, the bar has no Cycles and the route shows the list', async function () {
    const { host } = await startKiln(this.owner, fakeHost())
    await visit('/insights/cycles')

    await value(currentURL).should.equal('/')
    await new ShellHarness(ember()).nav.should.eql(['Stacks', 'Inbox', 'Review requests'])
    await value(() => host.serverCalls).should.eql([])
    await a11yAuditChecked()
  })

  // The joined design: Insights opens the Feature cycles tab, and Coder insights is the other tab.
  test('a person opens Insights, and sees the board of the feature cycles', async function () {
    await startKiln(this.owner, cyclesHost())
    await visit('/insights/cycles')

    await value(currentURL).should.equal('/insights/cycles')
    const page = new CyclesHarness(ember())
    await page.scope.should.equal('Team HAR · the last 22 weeks')
    await page.metrics.should.eql([
      'LIVE FEATURES 1.4 each week 31 features in 22 weeks',
      'MERGE TO LIVE 5 days 3 to 8 days, P10 to P90',
      'ROLLOUTS WITH A HALT 39% 12 of 31 rollouts had a halt or a kill. Halts from 26 of 31 Live features. Waffle and GitHub deployments report no halts.',
      'TIME TO RESTORE 2.4 days from a halt to the next step',
    ])
    await page.coverage.should.equal(
      'Halts from 26 of 31 Live features. Waffle and GitHub deployments report no halts.',
    )
    await page.now.should.equal('driver.playwright')
    await page.stages.should.eql([
      'Build 9 days',
      'Wait 0.5 days',
      'Rollout 25%, 1 day so far',
      'Bake 24 h',
      'Live',
    ])
    await page.signals.should.equal(
      'Signals: 18 likely days 5 issues 1 team spread 13 to 29 3 guards no approval halts 0',
    )
    await page.headline.should.equal('Live in 3 to 8 days, most likely 5')
    await page.note.should.equal(
      'Rollout: 0.5 to 4 days left. Bake: 1 day. From 2,000 runs over the 10 Live features most like it.',
    )
    await page.runs.should.equal(
      'Days to Live in 2,000 runs: P10 3 days, median 5 days, P90 8 days.',
    )
    await page.check.should.equal(
      '19 of 22 features went Live inside the range of their first prediction: 86%. The target is 80%.',
    )
    await page.likeNote.should.equal(
      '5 of these 10 features halted in their rollout. 3 use Waffle, so Kiln has no halts for them.',
    )
    await grid().rowCount.should.equal(10)
    await grid().cell(0, 'flag').text.should.equal('runner.split')
    await grid().cell(0, 'source').text.should.equal('Benchdog')
    await grid().cell(2, 'halts').text.should.equal('1')
    await grid().cell(3, 'source').text.should.equal('Waffle')
    await grid().cell(3, 'halts').text.should.equal('n/a')
    await grid().cell(9, 'live').text.should.equal('20.3')
    await page.cycles.should.contain('runner.split Benchdog 16 d 10.9 d')
    await page.cycles.should.contain('runner.cache GitHub · no flag 9 d 5.5 d')
    await page.chart.should.equal(
      'The cycles of the last 12 Live features of HAR in days: build, wait, rollout and bake, with the steps of each rollout. 7 use Benchdog, 3 use Waffle and 2 have no flag. 5 of the 10 rollouts had a halt. The longest cycle is driver.webkit at 20.3 days.',
    )
    await page.noFlag.should.equal(
      'runner.cache has no flag. Its stages: Build 4.5 days Wait 1 day Live at the deploy Rollout 0 days, bake 0 days.',
    )
    await a11yAuditChecked()
  })

  test('a halt changes the feature now and its prediction', async function () {
    await startKiln(this.owner, cyclesHost('halted'))
    await visit('/insights/cycles')
    const page = new CyclesHarness(ember())

    await page.stages.should.contain('Halted at 25% by a guard')
    await page.headline.should.equal('Live in 5 to 12 days, most likely 8')
    await page.note.should.equal(
      'A guard halted the rollout at 25%. Halted features of HAR took 2.4 days to restore. Kiln now compares the halts too.',
    )
    await page.likeNote.should.equal('10 of these 10 features halted in their rollout.')
    await a11yAuditChecked()
  })

  test('a team with 9 Live features gets no prediction yet', async function () {
    await startKiln(this.owner, cyclesHost('few'))
    await visit('/insights/cycles')
    const page = new CyclesHarness(ember())

    await page.headline.should.equal('A prediction needs 10 Live features. HAR has 9.')
    await page.runs.should.equal('')
    await page.check.should.equal(
      'The check starts when HAR has more than 10 Live features. Kiln predicts each past feature from the features that were Live before it.',
    )
    await a11yAuditChecked()
  })

  test('a server that fails shows the empty page with its error', async function () {
    await startKiln(
      this.owner,
      fakeHost()
        .serve('GET', '/flags', 200, ON)
        .serve('GET', '/cycles', 500, { error: 'The server failed' }),
    )
    await visit('/insights/cycles')

    await new CyclesHarness(ember()).empty.should.equal('Kiln cannot show the feature cycles')
    await value(() => find('[role=alert]')?.textContent.trim()).should.equal(
      'The server answered 500',
    )
    await a11yAuditChecked()
  })

  test('a person in no team sees why', async function () {
    await startKiln(
      this.owner,
      fakeHost()
        .serve('GET', '/flags', 200, ON)
        .serve('GET', '/cycles', 403, { error: 'You are not in this team' }),
    )
    await visit('/insights/cycles')

    await new CyclesHarness(ember()).empty.should.equal('No team')
    await a11yAuditChecked()
  })
})
