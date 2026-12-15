import type { PlayContext } from '@jig-ts/harnessed'
import { IssuesHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/** Tracker WI-20: a person saves the work of dokafor as a view for the team (FR-21). */
export const story = {
  name: 'Kiln/Issues/Saved views',
  setup: withIssues({ views: true }),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssuesHarness(env)
    await step('A saved view of the team is in the menu', async () => {
      await page.setFilter('Assignee', 'dokafor')
      await page.saveView('Work of dokafor', 'The team')
      await page.savedViews.should.eql(['All issues', 'Work of dokafor (team)'])
      await page.groups.should.eql([
        'In progress 1 · likely 3 days',
        'In review 1 · likely 3 days',
        'In release 1 · likely 3 days',
        'Live 1 · likely 5 days',
      ])
    })
  },
}

export const template = <template><IssuesStage /></template>
