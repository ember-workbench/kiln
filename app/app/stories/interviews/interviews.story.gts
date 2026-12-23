import type { PlayContext } from '@jig-ts/harnessed'
import { InterviewsHarness } from '@kiln/test-support'
import Interviews from 'kiln/components/interviews'
import ShellFrame from 'kiln/components/shell/frame'
import { STORY_LINE, withInterviews } from 'kiln/stories/interviews/seed'

/**
 * The Interviews page (plan "Kiln, pared down", K-5): the form of a new interview with Foreman.
 * The play function writes the line, so the start button becomes active.
 */
export const story = {
  name: 'Kiln/Interviews/List',
  setup: withInterviews(),
  play: async ({ env, step }: PlayContext) => {
    const page = new InterviewsHarness(env)
    await step('The form starts with the kind Idea, and waits for a line', async () => {
      await page.kind.should.equal('Idea')
      await page.canStart.should.equal(false)
    })
    await step('With a line, the user can start', async () => {
      await page.fillText(STORY_LINE)
      await page.canStart.should.equal(true)
    })
  },
}

export const template = <template>
  <ShellFrame><Interviews /></ShellFrame>
</template>
