import type { PlayContext } from '@jig-ts/harnessed'
import { TimelineHarness } from '@ember-lattice/test-support'
import { latticeLinksV2With } from '@kiln/host'
import { StoryStickHarness } from '@kiln/test-support'
import { withStick } from 'kiln/stories/seed'
import StickStage from 'kiln/stories/stick/stick-stage'

/** Tracker FR-5: WI-9 has no estimate. The stick uses the team default, with a dashed bar. */
export const story = {
  name: 'Kiln/StoryStick/An item with no estimate',
  setup: withStick(latticeLinksV2With({ 'WI-9': { min: null, median: 0, max: null } })),
  play: async ({ env, step }: PlayContext) => {
    const bars = TimelineHarness.named(env, 'The story stick of The template is the configuration')
    await step('WI-9 has the tone of the team default', () =>
      bars.tone('WI-9').should.equal('defaulted'),
    )
    await step('The stats count it', () =>
      new StoryStickHarness(env).stats.should.contain('No estimate 1'),
    )
  },
}

export const template = <template><StickStage /></template>
