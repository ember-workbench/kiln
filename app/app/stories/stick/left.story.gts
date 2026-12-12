import type { PlayContext } from '@jig-ts/harnessed'
import { TimelineHarness } from '@ember-lattice/test-support'
import { StoryStickHarness } from '@kiln/test-support'
import { StickView } from 'kiln/enums'
import { withStick } from 'kiln/stories/seed'
import StickStage from 'kiln/stories/stick/stick-stage'

/** Tracker FR-7: what is left. Done work has no bar, and the open work starts at 0. */
export const story = {
  name: 'Kiln/StoryStick/What is left',
  setup: withStick(),
  play: async ({ env, step }: PlayContext) => {
    const bars = TimelineHarness.named(env, 'The story stick of The template is the configuration')
    await step('Done work has no bar', () => bars.renderedBarIds.should.not.contain('WI-1'))
    await step('The span of the medians is shorter', () =>
      new StoryStickHarness(env).stats.should.contain('The medians alone 24 points'),
    )
  },
}

export const template = <template><StickStage @view={{StickView.Left}} /></template>
