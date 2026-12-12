import type { PlayContext } from '@jig-ts/harnessed'
import { GridHarness } from '@ember-lattice/test-support'
import { CyclesHarness } from '@kiln/test-support'
import { withCycles } from 'kiln/stories/seed'
import CyclesStage from 'kiln/stories/cycles/cycles-stage'

/**
 * Tracker WI-32: the feature cycles of HAR, the InsightsCycles board. driver.playwright is at
 * 25% of its rollout, and Kiln predicts it from the 10 Live features most like it.
 */
export const story = {
  name: 'Kiln/Insights/Feature cycles',
  setup: withCycles('running'),
  play: async ({ env, step }: PlayContext) => {
    const page = new CyclesHarness(env)
    await step('The halt rate says where the halts come from', () =>
      page.coverage.should.equal(
        'Halts from 26 of 31 Live features. Waffle and GitHub deployments report no halts.',
      ),
    )
    await step('The feature now has a prediction', () =>
      page.headline.should.equal('Live in 3 to 8 days, most likely 5'),
    )
    await step('A Waffle feature shows n/a for its halts', () =>
      GridHarness.named(env, 'The 10 Live features most like it')
        .cell(3, 'halts')
        .text.should.equal('n/a'),
    )
    await step('The chart has the last 12 features', () => page.cycles.should.have.length(12))
  },
}

export const template = <template><CyclesStage /></template>
