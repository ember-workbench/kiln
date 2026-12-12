import type { PlayContext } from '@jig-ts/harnessed'
import { IssuesHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/** Tracker WI-24, FR-27: Linear backs the team HAR. Each edit goes to Linear first. */
export const story = {
  name: 'Kiln/Issues/A Linear-backed team',
  setup: withIssues({ select: 62, linear: true }),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssuesHarness(env)
    await step('The page says that Linear backs the team', () =>
      page.linear.should.equal(
        'Linear backs this team Kiln sends each edit to Linear first. The issues change when Linear has the edit.',
      ),
    )
    await step('The issues keep their keys', () =>
      page.rows.should.contain(
        '!! High HAR-62 The Playwright driver 5 pt 3–13 A Assignee: agent-a',
      ),
    )
  },
}

export const template = <template><IssuesStage /></template>
