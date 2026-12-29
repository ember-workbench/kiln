import type { PlayContext } from '@jig-ts/harnessed'
import { IssuePanelHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/** Tracker WI-26, FR-29: the type and the custom fields of HAR-62 in the issue panel. */
export const story = {
  name: 'Kiln/Issues/Custom fields',
  setup: withIssues({ parity: true, select: 62 }),
  play: async ({ env, step }: PlayContext) => {
    const panel = new IssuePanelHarness(env)
    await step('The panel has the type and the custom fields', () =>
      panel.hasCustomFields.should.equal(true),
    )
  },
}

export const template = <template><IssuesStage /></template>
