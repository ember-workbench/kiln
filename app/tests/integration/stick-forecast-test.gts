import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { teamHistory, type LiveRecord, type StickRequest } from '@kiln/tracker'
import { IssueStickHarness } from '@kiln/test-support'
import StickForecast from 'kiln/components/story-stick/forecast'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'

const DAY = 86_400_000

/** A Live issue of 3 days: it builds in 3 days and ships in 2. */
const live = (n: number): LiveRecord => ({
  estimate: { min: 2, median: 3, max: 5 },
  startedAt: n * DAY,
  reviewAt: null,
  mergedAt: (n + 3) * DAY,
  liveAt: (n + 5) * DAY,
})

const request: StickRequest = {
  mode: 'blockers',
  items: [
    {
      id: 'HAR-62',
      title: 'The Playwright driver',
      team: 'agent-a',
      state: null,
      estimate: { min: 3, median: 5, max: 13 },
      blockers: [],
    },
  ],
}

// The forecast panel of a team with too little history (Kiln Tracker FR-24): it gives no
// length of time, but it still shows where the plan ends in estimated days.
module('Integration | the forecast panel (Tracker WI-16, FR-24)', function (hooks) {
  setupRenderingTest(hooks)

  test('a team with 6 Live issues gets no forecast, and the ends in estimated days only', async function () {
    const history = teamHistory(Array.from({ length: 6 }, (_, n) => live(n)))
    const tally = { count: 6, inside: 5, rate: 5 / 6 }

    // The markup has no Kiln styles, so it gives its own colours to the contrast check of axe.
    await render(
      <template>
        <section data-test-kiln-issue-stick style='color: #111; background: #fff'>
          <StickForecast
            @request={{request}}
            @history={{history}}
            @tally={{tally}}
            @team='HAR'
            @inTime={{true}}
          />
        </section>
      </template>,
    )

    const page = new IssueStickHarness(ember())
    await page.forecast.should.contain(
      'Kiln gives a forecast after 20 Live issues of HAR. HAR has 6.',
    )
    await page.chances.should.eql([])
    await page.histogram.should.match(/^Histogram of the end of the plan in 2,000 runs\./)
    await a11yAuditChecked()
  })
})
