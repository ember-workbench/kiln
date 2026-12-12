import type { PlayContext } from '@jig-ts/harnessed'
import { CoderInsightsHarness } from '@kiln/test-support'
import CoderInsights from 'kiln/components/coder-insights/index'
import { withList } from 'kiln/stories/seed'
import { insightsPwaHost, REPO } from './hosts.ts'

/** FR-23: in the PWA, the place of the Run button says where the run works. */
export const story = {
  name: 'Kiln/CoderInsights/PWA',
  setup: withList(insightsPwaHost),
  play: async ({ env, step }: PlayContext) => {
    const screen = new CoderInsightsHarness(env)
    await step('The place of the Run button names the desktop app', async () => {
      await screen.runNote.should.equal('Run Coder insights in the Kiln desktop app')
      await screen.runButtons.should.equal(0)
    })
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'>
    <CoderInsights @repo={{REPO}} />
  </div>
</template>
