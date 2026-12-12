import type { PlayContext } from '@jig-ts/harnessed'
import { latticeLinks } from '@kiln/host'
import { StoryStickHarness } from '@kiln/test-support'
import { withStick } from 'kiln/stories/seed'
import StickStage from 'kiln/stories/stick/stick-stage'

/** Tracker FR-7: links.json version 1 has no estimates, so the stick says so and draws nothing. */
export const story = {
  name: 'Kiln/StoryStick/links.json version 1',
  setup: withStick(latticeLinks()),
  play: async ({ env, step }: PlayContext) => {
    await step('The page says that the plan has no estimates', () =>
      new StoryStickHarness(env).notice.should.match(/^This plan has no estimates/),
    )
  },
}

export const template = <template><StickStage @plan='2026-12-01-lattice-plan' /></template>
