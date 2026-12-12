import type { PlayContext } from '@jig-ts/harnessed'
import { TimelineHarness } from '@ember-lattice/test-support'
import { StoryStickHarness } from '@kiln/test-support'
import { withStick } from 'kiln/stories/seed'
import StickStage from 'kiln/stories/stick/stick-stage'

/** Tracker FR-7: WI-7 is selected. The panel gives its estimates, its start and its slack. */
export const story = {
  name: 'Kiln/StoryStick/A selected bar',
  setup: withStick(),
  play: async ({ env, step }: PlayContext) => {
    const bars = TimelineHarness.named(env, 'The story stick of The template is the configuration')
    await step('WI-7 is selected', () => bars.selectedBarId.should.equal('WI-7'))
    await step('The panel says why it starts at 8', () =>
      new StoryStickHarness(env).reasons.should.contain(
        'It starts at 8 points, after WI-4 (Engine options and features as grid args), which ends at 8.',
      ),
    )
  },
}

export const template = <template><StickStage @selected='WI-7' /></template>
