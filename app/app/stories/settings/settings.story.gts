import type { PlayContext } from '@jig-ts/harnessed'
import { TeamSettingsHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import SettingsStage from 'kiln/stories/settings/settings-stage'

/** Tracker WI-26, FR-29: the types, fields, templates and rules of HAR, for an admin. */
export const story = {
  name: 'Kiln/Settings/Types, fields, templates and rules',
  setup: withIssues({ parity: true }),
  play: async ({ env, step }: PlayContext) => {
    const page = new TeamSettingsHarness(env)
    await step('HAR has the type Bug', () => page.types.should.eql(['Bug']))
    await step('HAR has the fields Size and Website', async () => {
      await page.chooseTab('Fields')
      await page.fields.should.eql(['Size · Select · S, M, L', 'Website · Url'])
    })
    await step('The rule sets the assignee in review', async () => {
      await page.chooseTab('Rules')
      await page.rules.should.eql([
        'Review to joegaudet · When an issue moves to In review, set the assignee to joegaudet',
      ])
    })
  },
}

export const template = <template><SettingsStage /></template>
