import type { PlayContext } from '@jig-ts/harnessed'
import { GridHarness } from '@ember-lattice/test-support'
import { IssuesHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/** Tracker WI-20: the sheet of HAR sets the priority of two issues at a time (FR-21). */
export const story = {
  name: 'Kiln/Issues/The sheet',
  setup: withIssues({ views: true }),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssuesHarness(env)
    await step('Two selected rows get one priority', async () => {
      await page.chooseView('Sheet')
      const sheet = GridHarness.named(env, 'Sheet of the issues of HAR')
      await sheet.toggleRowSelection(5)
      await sheet.toggleRowSelection(6)
      await page.selectedCount.should.equal('2 issues selected')
      await page.bulkSet('Priority', 'High')
      await page.bulkReport.should.equal('Kiln changed 2 issues.')
    })
  },
}

export const template = <template><IssuesStage /></template>
