import type { PlayContext } from '@jig-ts/harnessed'
import { TimelineHarness } from '@ember-lattice/test-support'
import { PlaceMode } from '@kiln/tracker'
import { StoryStickHarness } from '@kiln/test-support'
import { withStick } from 'kiln/stories/seed'
import StickStage from 'kiln/stories/stick/stick-stage'

/** Tracker FR-4: one bar at a time in each lane, with 2 lanes for Render, the main team. */
export const story = {
  name: 'Kiln/StoryStick/Two lanes of Render',
  setup: withStick(),
  play: async ({ env, step }: PlayContext) => {
    const page = new StoryStickHarness(env)
    const bars = TimelineHarness.named(env, 'The story stick of The template is the configuration')
    await step('The toolbar shows the lane mode and 2 lanes', () =>
      page.choices.should.eql(['One bar at a time in each lane', '2', 'The whole plan']),
    )
    await step('Render has two rows of lanes', () =>
      bars.groups.should.eql([
        'Render · lane 1',
        'Render · lane 2',
        'Editing and UI',
        'Data and UI',
        'UI',
        'Docs',
      ]),
    )
  },
}

export const template = <template><StickStage @mode={{PlaceMode.Lanes}} @lanes={{2}} /></template>
