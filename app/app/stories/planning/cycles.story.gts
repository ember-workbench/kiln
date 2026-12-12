import type { PlayContext } from '@jig-ts/harnessed'
import { IssuePanelHarness, PlanningHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import PlanningStage from 'kiln/stories/planning/planning-stage'

/** Tracker WI-22, FR-23: the cycles of HAR against their capacity, and the triage of HAR-67. */
export const story = {
  name: 'Kiln/Planning/Cycles and triage',
  setup: withIssues({ planning: true }),
  play: async ({ env, step }: PlayContext) => {
    const page = new PlanningHarness(env)
    const panel = new IssuePanelHarness(env)
    await step('Cycle 4 has medians of 18 of 24 points', async () => {
      await page.chooseTab('Cycles')
      await page.cycles.should.contain(
        'Cycle 4 2026-12-01 to 2026-12-14 · 5 issues · medians 18 of 24 points',
      )
    })
    await step('HAR-67 waits in triage', async () => {
      await page.chooseTab('Triage')
      await page.openIssue('HAR-67')
      await panel.subscribers.should.equal('benchdog follows it.')
    })
  },
}

export const template = <template><PlanningStage /></template>
