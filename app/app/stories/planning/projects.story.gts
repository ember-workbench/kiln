import type { PlayContext } from '@jig-ts/harnessed'
import { PlanningHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import PlanningStage from 'kiln/stories/planning/planning-stage'

/** Tracker WI-22, FR-23: the projects of HAR by initiative, with the milestones of one. */
export const story = {
  name: 'Kiln/Planning/Projects',
  setup: withIssues({ planning: true }),
  play: async ({ env, step }: PlayContext) => {
    const page = new PlanningHarness(env)
    await step('The project Playwright driver is on track', () =>
      page.projects.should.contain(
        'Browsers Playwright driver Started · Lead joegaudet · 5 issues · likely 18 days joegaudet/harnessed On track HAR-60 is ready to merge. HAR-61 and HAR-62 wait for review.',
      ),
    )
    await step('The project shows its milestones', async () => {
      await page.openProject('Playwright driver')
      await page.milestones.should.eql([
        'Chromium · by 2026-12-11',
        'WebKit and Firefox · by 2026-12-24',
      ])
    })
  },
}

export const template = <template><PlanningStage /></template>
