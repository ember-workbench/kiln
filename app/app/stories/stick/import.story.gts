import type { PlayContext } from '@jig-ts/harnessed'
import { PlanImportHarness } from '@kiln/test-support'
import { withPlanImport } from 'kiln/stories/seed'
import StickStage from 'kiln/stories/stick/stick-stage'

/**
 * Tracker FR-14: the owner imports the template plan of Lattice into the team KLN. Each work item
 * becomes an issue, and each blocker a blocks relation. A second import makes no copy.
 */
export const story = {
  name: 'Kiln/StoryStick/Import into the team',
  setup: withPlanImport(),
  play: async ({ env, step }: PlayContext) => {
    const page = new PlanImportHarness(env)
    await step('The button is in the toolbar, as board Stick has it', () =>
      page.button.should.equal('Import into the team'),
    )
    await step('The import writes 11 issues and 14 blockers', async () => {
      await page.import()
      await page.report.should.eql([
        'Kiln imported 11 work items into KLN.',
        '11 new, 0 changed, 0 with no change.',
        '14 blockers.',
      ])
    })
  },
}

export const template = <template><StickStage /></template>
