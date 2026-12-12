import type { PlayContext } from '@jig-ts/harnessed'
import { PaletteHarness } from '@scribe-ts/test-support'
import { IssuesHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/** Tracker WI-21: the palette on the issue HAR-62, and a search of the local team (FR-22). */
export const story = {
  name: 'Kiln/Issues/Palette',
  setup: withIssues({ palette: true, select: 62 }),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssuesHarness(env)
    const palette = new PaletteHarness(env)
    await step('The palette shows the commands of HAR-62', async () => {
      await page.openPalette()
      await palette.type('est')
      await palette.labels.should.include('Set the estimates of HAR-62')
    })
    await step('Search finds the issues of the team', async () => {
      await palette.type('fixtures')
      await palette.labels.should.include('HAR-63 The fixtures')
    })
  },
}

export const template = <template><IssuesStage /></template>
