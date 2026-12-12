import type { PlayContext } from '@jig-ts/harnessed'
import { CyclesHarness } from '@kiln/test-support'
import { withCycles } from 'kiln/stories/seed'
import CyclesStage from 'kiln/stories/cycles/cycles-stage'

/** Tracker WI-32 (FR-34): a team with 9 Live features gets no prediction yet. */
export const story = {
  name: 'Kiln/Insights/Too few features',
  setup: withCycles('few'),
  play: async ({ env, step }: PlayContext) => {
    const page = new CyclesHarness(env)
    await step('Kiln says why it has no prediction', () =>
      page.headline.should.equal('A prediction needs 10 Live features. HAR has 9.'),
    )
    await step('The page has no chart of the runs', () => page.runs.should.equal(''))
  },
}

export const template = <template><CyclesStage /></template>
