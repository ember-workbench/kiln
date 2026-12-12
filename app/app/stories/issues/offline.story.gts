import type { PlayContext } from '@jig-ts/harnessed'
import { IssuePanelHarness, IssuesHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/** Tracker WI-13, FR-12: no network. Two edits wait in the local copy until the sync. */
export const story = {
  name: 'Kiln/Issues/Offline, with two edits that wait',
  setup: withIssues({ select: 62, offline: true }),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssuesHarness(env)
    await step('The chip and the alert count the edits that wait', async () => {
      await page.sync.should.equal('Offline · 2 edits wait')
      await page.offline.should.contain('Kiln sends the estimate of HAR-62 and the state of HAR-63')
    })
    await step('The panel says that the issue waits to sync', () =>
      new IssuePanelHarness(env).waits.should.equal('Waits to sync'),
    )
  },
}

export const template = <template><IssuesStage /></template>
