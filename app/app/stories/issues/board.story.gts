import type { PlayContext } from '@jig-ts/harnessed'
import { BoardHarness } from '@ember-lattice/test-support'
import { IssuesHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/** Tracker WI-13: the board of HAR, from Backlog to Live. Triage stays off the board. */
export const story = {
  name: 'Kiln/Issues/The board',
  setup: withIssues({ select: 63 }),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssuesHarness(env)
    await step('The board has seven lanes after triage', async () => {
      await page.chooseView('Board')
      await BoardHarness.named(env, 'Board of the issues by state').lanes.should.eql([
        'backlog',
        'todo',
        'started',
        'review',
        'done',
        'in-release',
        'live',
      ])
      await page.boardNote.should.contain('1 issue waits in triage and is not on the board yet.')
    })
  },
}

export const template = <template><IssuesStage /></template>
