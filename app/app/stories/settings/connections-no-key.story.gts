import type { PlayContext } from '@jig-ts/harnessed'
import { ConnectionsHarness } from '@kiln/test-support'
import Connections from 'kiln/components/connections'
import ShellFrame from 'kiln/components/shell/frame'
import { withConnections } from 'kiln/stories/seed'

/**
 * Board Connections with the tweak Kiln server off: the server has no private key of the Kiln
 * GitHub App, so the page has no Remove and says why.
 */
export const story = {
  name: 'Kiln/Settings/Connections, no private key',
  setup: withConnections({ remove: false }),
  play: async ({ env, step }: PlayContext) => {
    const page = new ConnectionsHarness(env)
    await step('The page says why it has no Remove', async () => {
      await page.canRemove('joegaudet').should.equal(false)
      await page.note.should.match(/^The Kiln server has no private key/)
      await page.canDisconnect.should.equal(true)
    })
  },
}

export const template = <template>
  <ShellFrame><Connections /></ShellFrame>
</template>
