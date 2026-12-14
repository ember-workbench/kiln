import type { PlayContext } from '@jig-ts/harnessed'
import { WhiteLabelHarness, WhiteLabelPreviewHarness } from '@kiln/test-support'
import LiveryStyle from 'kiln/components/livery/style'
import ShellFrame from 'kiln/components/shell/frame'
import WhiteLabel from 'kiln/components/white-label'
import { ACME_LIVERY, withLivery } from 'kiln/stories/seed'

/**
 * Board Branding: the White label settings with the Acme Review livery of the team (TP-8). The
 * 5 checks pass, so Save is on. The play function picks Yellow: 3 checks fail and Save waits,
 * then Blue again.
 */
export const story = {
  name: 'Kiln/Settings/White label',
  setup: withLivery(ACME_LIVERY),
  play: async ({ env, step }: PlayContext) => {
    const page = new WhiteLabelHarness(env)
    await step('The screen starts from the Acme Review livery', async () => {
      await page.preset.should.equal('Acme Review')
      await new WhiteLabelPreviewHarness(env).name.should.equal('Acme Review')
      await page.canSave.should.equal(true)
    })
    await step('Yellow fails 3 checks, and Save waits', async () => {
      await page.pickSwatch('Yellow #eab308')
      await page.verdict.should.match(/^3 checks fail\./)
      await page.canSave.should.equal(false)
      await page.pickSwatch('Blue #2f5bd3')
      await page.canSave.should.equal(true)
    })
  },
}

export const template = <template>
  <LiveryStyle />
  <ShellFrame><WhiteLabel /></ShellFrame>
</template>
