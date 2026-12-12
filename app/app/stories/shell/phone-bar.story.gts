import type { PlayContext } from '@jig-ts/harnessed'
import { ShellHarness } from '@kiln/test-support'
import KilnNav from 'kiln/components/kiln-nav'
import { withList } from 'kiln/stories/seed'

/**
 * FR-24: the bar at 390 CSS px. The row of links hides, and a menu button opens a sheet with
 * the same links: the narrow bar of the Joinery shells (web-stacked).
 */
export const story = {
  name: 'Kiln/Shell/Phone bar',
  setup: withList(),
  parameters: { viewport: 'phone' },
  play: async ({ env, step }: PlayContext) => {
    const shell = new ShellHarness(env)
    await step('The row of links does not show', async () => {
      await shell.navShown.should.eql([])
    })
    await step('The menu button shows, with the sheet closed', async () => {
      await shell.menuShown.should.equal(true)
      await shell.menuOpen.should.equal(false)
    })
  },
}

// The story test has no viewport of a phone, so the shell has the width of one.
export const template = <template>
  <div class='kiln-shell kiln-story' style='inline-size: 390px' data-test-kiln-shell>
    <header class='kiln-bar' data-test-kiln-bar>
      <span class='kiln-brand'>Kiln</span>
      <KilnNav />
    </header>
  </div>
</template>
