import type { PlayContext } from '@jig-ts/harnessed'
import { latticeLinksV2With } from '@kiln/host'
import { StoryStickHarness } from '@kiln/test-support'
import { withStick } from 'kiln/stories/seed'
import StickStage from 'kiln/stories/stick/stick-stage'

/** Tracker FR-4: WI-1 waits on WI-11, so the items of the loop have no place, and the page says so. */
export const story = {
  name: 'Kiln/StoryStick/A loop of blockers',
  setup: withStick(latticeLinksV2With({ 'WI-1': { depends: ['WI-11'] } })),
  play: async ({ env, step }: PlayContext) => {
    const page = new StoryStickHarness(env)
    await step('The message names the loop', () =>
      page.loop.should.match(/They block each other in a loop: WI-1 → WI-11 → WI-9/),
    )
    await step('The stats count the items with no place', () =>
      page.stats.should.contain('Not placed 10'),
    )
  },
}

export const template = <template><StickStage /></template>
