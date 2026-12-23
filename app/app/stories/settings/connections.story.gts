import type { PlayContext } from '@jig-ts/harnessed'
import { ConnectionConfirmHarness, ConnectionsHarness } from '@kiln/test-support'
import Connections from 'kiln/components/connections'
import ShellFrame from 'kiln/components/shell/frame'
import { withConnections } from 'kiln/stories/seed'

/**
 * Board Connections: the two installs of the Kiln GitHub App. The play function opens the
 * confirm of a remove, which names the account, and cancels it.
 */
export const story = {
  name: 'Kiln/Settings/Connections',
  setup: withConnections(),
  play: async ({ env, step }: PlayContext) => {
    const page = new ConnectionsHarness(env)
    await step('The list shows the account and the organization', async () => {
      await page.heading.should.equal('2 connections')
      await page.canRemove('ember-workbench').should.equal(true)
    })
    await step('Remove asks for a confirm that names the account', async () => {
      await page.remove('ember-workbench')
      const confirm = new ConnectionConfirmHarness(env)
      await confirm.title.should.equal('Remove the connection to ember-workbench?')
      await confirm.cancel()
      await page.heading.should.equal('2 connections')
    })
  },
}

export const template = <template>
  <ShellFrame><Connections /></ShellFrame>
</template>
