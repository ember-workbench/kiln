import type { PlayContext } from '@jig-ts/harnessed'
import { IssueStickHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssueStickStage from 'kiln/stories/issue-stick/issue-stick-stage'

/**
 * Tracker WI-16: the story stick over the issues of the project Playwright driver of HAR, with
 * the forecast panel of the Plan board: when what is left lands, the chance to land by each
 * count of weeks, and the check of the ranges.
 */
export const story = {
  name: 'Kiln/IssueStick/The stick of a project, with the forecast',
  setup: withIssues({ forecast: true }),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssueStickHarness(env)
    await step('The forecast says when what is left lands', () =>
      page.forecast.should.contain('What is left lands in 1 to 2.5 weeks, most likely 1.5.'),
    )
    await step('The chance to land grows each week', () =>
      page.chances.should.eql(['1 week 20%', '2 weeks 83%', '3 weeks 96%']),
    )
    await step('The item that sets the span is HAR-62', () =>
      page.critical.should.contain('HAR-62 sets the span'),
    )
  },
}

export const template = <template><IssueStickStage @project='Playwright driver' /></template>
