import type { PlayContext } from '@jig-ts/harnessed'
import { EstimatesHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import EstimatesStage from 'kiln/stories/estimates/estimates-stage'

/**
 * Tracker WI-23, FR-25 and FR-26: the insights of the estimates of HAR: the range check, the
 * times of each size, the projects and the cycles, and the flow of the states.
 */
export const story = {
  name: 'Kiln/Estimates/The insights of the team',
  setup: withIssues({ forecast: true }),
  play: async ({ env, step }: PlayContext) => {
    const page = new EstimatesHarness(env)
    await step('The range check is under its target', () =>
      page.check.should.contain('22 of 28 Live issues of HAR landed inside their range: 79%.'),
    )
    await step('Each project shows its points done and left', () =>
      page.projects.should.contain('Playwright driver 0 of 18 points done · 18 left · 5 issues'),
    )
    await step('The flow counts the issues in each state', () =>
      page.flow.should.contain('Live 28'),
    )
  },
}

export const template = <template><EstimatesStage /></template>
