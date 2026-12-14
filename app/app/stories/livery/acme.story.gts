import type { PlayContext } from '@jig-ts/harnessed'
import { ShellHarness, SidebarHarness } from '@kiln/test-support'
import LiveryStyle from 'kiln/components/livery/style'
import ShellFrame from 'kiln/components/shell/frame'
import ShellToolbar from 'kiln/components/shell/toolbar'
import { ACME_LIVERY, withLivery } from 'kiln/stories/seed'

/**
 * Board AcmeExample: the team livery of the Kiln server (TP-7). The sidebar has the name and the
 * mark of Acme Review, and each brand colour comes from its accent and its paper.
 */
export const story = {
  name: 'Kiln/Livery/Acme Review',
  setup: withLivery(ACME_LIVERY),
  play: async ({ env, step }: PlayContext) => {
    await step('The sidebar has the name and the mark of the livery', async () => {
      await new ShellHarness(env).brand.should.equal('Acme Review')
      await new SidebarHarness(env).mark.should.equal('A')
    })
  },
}

export const template = <template>
  <LiveryStyle />
  <ShellFrame>
    <ShellToolbar><h1>Stacks</h1></ShellToolbar>
    <p>The stacks of the list.</p>
  </ShellFrame>
</template>
