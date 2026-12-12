import type { PlayContext } from '@jig-ts/harnessed'
import { BoardHarness } from '@ember-lattice/test-support'
import { IssuesHarness } from '@kiln/test-support'
import { NONE } from '@kiln/tracker-docs'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/** Tracker WI-20: the board of HAR with a swimlane for each assignee (FR-21). */
export const story = {
  name: 'Kiln/Issues/The board with swimlanes',
  setup: withIssues({ views: true }),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssuesHarness(env)
    await step('Each assignee has a swimlane, and no assignee is last', async () => {
      await page.chooseView('Board')
      await page.setSwimlanes('Assignee')
      const board = BoardHarness.named(env, 'Board of the issues by state')
      await board.swimlanes.should.eql(['agent-a', 'dokafor', NONE])
      await board.swimlaneTitle(NONE).should.contain('No assignee')
    })
  },
}

export const template = <template><IssuesStage /></template>
