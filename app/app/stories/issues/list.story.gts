import type { PlayContext } from '@jig-ts/harnessed'
import { IssuePanelHarness, IssuesHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/**
 * Tracker WI-13: the issues of HAR by state, as the Issues board has them. HAR-62 is open, with
 * its three estimates, its stages and its effect on the plan. Agent A has it open too.
 */
export const story = {
  name: 'Kiln/Issues/The list, with HAR-62 open',
  setup: withIssues({ select: 62, presence: true }),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssuesHarness(env)
    const panel = new IssuePanelHarness(env)
    await step('The line over the title counts the issues', () =>
      page.eyebrow.should.equal('TEAM HAR · 9 ISSUES · 1 IN TRIAGE'),
    )
    await step('The panel shows the three estimates and the effect on the plan', async () => {
      await panel.estimate.should.equal('3 / 5 / 13')
      await panel.effect.should.contain('0 to 8 points')
    })
    await step('The panel says who else has the issue open', () =>
      panel.presence.should.contain('You and agent-a edit this issue now.'),
    )
  },
}

export const template = <template><IssuesStage /></template>
