import type { PlayContext } from '@jig-ts/harnessed'
import { IssueStickHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssueStickStage from 'kiln/stories/issue-stick/issue-stick-stage'

/** Tracker FR-16: the stick of the cycle Cycle 3 of HAR. Its two issues are finished. */
export const story = {
  name: 'Kiln/IssueStick/The stick of a cycle',
  setup: withIssues(),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssueStickHarness(env)
    await step('The title names the cycle', async () => {
      await page.eyebrow.should.equal('Cycle · HAR')
      await page.title.should.equal('Cycle 3')
    })
  },
}

export const template = <template><IssueStickStage @cycle='Cycle 3' /></template>
