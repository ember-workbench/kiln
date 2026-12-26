import type { PlayContext } from '@jig-ts/harnessed'
import { ShellHarness } from '@kiln/test-support'
import ShellFrame from 'kiln/components/shell/frame'
import ShellToolbar from 'kiln/components/shell/toolbar'
import { withList } from 'kiln/stories/seed'

/** FR-24: under 600 CSS px the panes stack, one above the other. */
export const story = {
  name: 'Kiln/Shell/Phone panes',
  setup: withList(),
  parameters: { viewport: 'phone' },
  play: async ({ env, step }: PlayContext) => {
    const shell = new ShellHarness(env)
    await step('The centre is under the sidebar, and nothing scrolls to the side', async () => {
      await shell.scrollsSideways.should.be.false()
      const panes = await shell.panes()
      if (panes.main.y <= panes.sidebar.y || panes.main.x !== panes.sidebar.x)
        throw new Error(`The panes do not stack: ${JSON.stringify(panes)}`)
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
