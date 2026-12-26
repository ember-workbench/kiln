import type { PlayContext } from '@jig-ts/harnessed'
import { ShellHarness } from '@kiln/test-support'
import ShellFrame from 'kiln/components/shell/frame'
import ShellInspector from 'kiln/components/shell/inspector'
import ShellToolbar from 'kiln/components/shell/toolbar'
import { withList } from 'kiln/stories/seed'

/**
 * Board Main: the three panes. The sidebar, the centre with its slim toolbar, and the inspector
 * of the page. The toolbar button hides the inspector, and ⌘B hides the sidebar.
 */
export const story = {
  name: 'Kiln/Shell/Panes',
  setup: withList(),
  play: async ({ env, step }: PlayContext) => {
    const shell = new ShellHarness(env)
    await step('The three panes show', async () => {
      await shell.sidebarShown.should.equal(true)
      await shell.inspectorShown.should.equal(true)
      await shell.inspectorPressed.should.equal('true')
    })
    await step('The toolbar has the title of the page', () => shell.toolbar.should.equal('Stacks'))
  },
}

export const template = <template>
  <ShellFrame>
    <ShellToolbar @inspector={{true}}><h1>Stacks</h1></ShellToolbar>
    <p>The stacks of the list.</p>
    <ShellInspector @label='Inspector'><p>Stack #12</p></ShellInspector>
  </ShellFrame>
</template>
