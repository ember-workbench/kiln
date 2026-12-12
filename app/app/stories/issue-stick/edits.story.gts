import type { PlayContext } from '@jig-ts/harnessed'
import { IssueStickHarness, StoryStickHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssueStickStage from 'kiln/stories/issue-stick/issue-stick-stage'

/**
 * Tracker FR-16: HAR-64 is selected. The panel sets its median and its lane, and adds a
 * blocker. Each edit is a write of the team document, with the undo of the person.
 */
export const story = {
  name: 'Kiln/IssueStick/The edits of a bar',
  setup: withIssues(),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssueStickHarness(env)
    await step('The panel offers HAR-63 as a blocker: no other item makes no loop', () =>
      page.edits.should.eql({ median: '2', lane: 'No one', blockers: ['HAR-63'] }),
    )
    await step('A new blocker shows in the reasons', async () => {
      await page.addBlocker('HAR-63')
      await new StoryStickHarness(env).reasons.should.contain(
        'Blocked by: HAR-62 and HAR-63. Blocks: none.',
      )
    })
  },
}

export const template = <template>
  <IssueStickStage @project='Playwright driver' @selected='HAR-64' />
</template>
