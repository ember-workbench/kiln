import type { PlayContext } from '@jig-ts/harnessed'
import { TimelineHarness } from '@ember-lattice/test-support'
import { StoryStickHarness } from '@kiln/test-support'
import { withStick } from 'kiln/stories/seed'
import StickStage from 'kiln/stories/stick/stick-stage'

/**
 * Tracker FR-7: the template plan of Lattice by blockers only, in rows by team. The medians draw
 * first, and the range of the span comes from the Web Worker.
 */
export const story = {
  name: 'Kiln/StoryStick/By blockers',
  setup: withStick(),
  play: async ({ env, step }: PlayContext) => {
    const page = new StoryStickHarness(env)
    const bars = TimelineHarness.named(env, 'The story stick of The template is the configuration')
    await step('The rows are by team', () =>
      bars.groups.should.eql(['Render', 'Editing and UI', 'Data and UI', 'UI', 'Docs']),
    )
    await step('The stats give the range from the worker', () =>
      page.stats.should.contain('Span 30 to 53 points, median 38'),
    )
  },
}

export const template = <template><StickStage /></template>
