import type { PlayContext } from '@jig-ts/harnessed'
import { ShellHarness } from '@kiln/test-support'
import ShellFrame from 'kiln/components/shell/frame'
import ShellToolbar from 'kiln/components/shell/toolbar'
import { withList } from 'kiln/stories/seed'

/** FR-24: under 600 CSS px the page shows first, and the sidebar is a drawer. */
export const story = {
  name: 'Kiln/Shell/Phone panes',
  setup: withList(),
  parameters: { viewport: 'phone' },
  play: async ({ env, step }: PlayContext) => {
    const shell = new ShellHarness(env)
    await step('The page shows first, and nothing scrolls to the side', async () => {
      await shell.scrollsSideways.should.be.false()
      await shell.sidebarShown.should.be.false()
      const { main } = await shell.panes()
      if (main.y !== 0) throw new Error(`The page starts at ${main.y} px`)
    })
    await step('The button opens the drawer, and its head closes it', async () => {
      await shell.openMenu()
      await shell.sidebarShown.should.be.true()
      await shell.closeMenu()
      await shell.sidebarShown.should.be.false()
    })
  },
}

// The story test has no viewport of a phone, so the frame has the width of one.
export const template = <template>
  <div class='kiln-story-phone'>
    <ShellFrame>
      <ShellToolbar><h1>Stacks</h1></ShellToolbar>
      <p>The stacks of the list.</p>
    </ShellFrame>
  </div>
</template>
