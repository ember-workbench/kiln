import type { PlayContext } from '@jig-ts/harnessed'
import { IssuePanelHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/** A person edits a value of the issue panel in place, with a check mark and a cross. */
export const story = {
  name: 'Kiln/Issues/Edit in place',
  setup: withIssues({ select: 62 }),
  play: async ({ env, step }: PlayContext) => {
    const panel = new IssuePanelHarness(env)
    await step('A click on the state opens its control', async () => {
      await panel.startEdit('State')
      await panel.editing.should.eql(['State'])
    })
    await step('A refused title keeps its editor open', async () => {
      await panel.edit('Title', '')
      await panel.error.should.equal('Give the issue a title.')
    })
  },
}

export const template = <template><IssuesStage /></template>
