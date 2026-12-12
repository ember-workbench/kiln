import type { PlayContext } from '@jig-ts/harnessed'
import { GridHarness } from '@ember-lattice/test-support'
import { IssuesHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/** Tracker WI-20: the table of HAR, with HAR-63 and HAR-64 as sub-issues of HAR-62 (FR-21). */
export const story = {
  name: 'Kiln/Issues/The table',
  setup: withIssues({ views: true }),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssuesHarness(env)
    await step('The sub-issues are tree rows under their parent', async () => {
      await page.chooseView('Table')
      const grid = GridHarness.named(env, 'Issues of HAR', [], 'treegrid')
      await grid.rowCount.should.equal(9)
      await grid.cell(4, 'issue').level.should.equal(2)
    })
  },
}

export const template = <template><IssuesStage /></template>
