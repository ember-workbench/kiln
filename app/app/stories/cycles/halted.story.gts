import type { PlayContext } from '@jig-ts/harnessed'
import { CyclesHarness } from '@kiln/test-support'
import { withCycles } from 'kiln/stories/seed'
import CyclesStage from 'kiln/stories/cycles/cycles-stage'

/** Tracker WI-32 (FR-35): a guard halts driver.playwright, and the prediction moves out. */
export const story = {
  name: 'Kiln/Insights/A halted feature',
  setup: withCycles('halted'),
  play: async ({ env, step }: PlayContext) => {
    const page = new CyclesHarness(env)
    await step('The rollout chip shows the halt', () =>
      page.stages.should.contain('Halted at 25% by a guard'),
    )
    await step('The prediction moves out', () =>
      page.headline.should.equal('Live in 5 to 12 days, most likely 8'),
    )
  },
}

export const template = <template><CyclesStage /></template>
