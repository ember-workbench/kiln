import type { PlayContext } from '@jig-ts/harnessed'
import { FlagInspectorHarness, OperateHarness } from '@kiln/test-support'
import { withOperate } from 'kiln/stories/seed'
import OperateStage from 'kiln/stories/operate/operate-stage'

/**
 * Board Operate: the row of a Waffle flag is one line. Its note and its link to the Django admin
 * are in the inspector, and the flag has no control.
 */
export const story = {
  name: 'Kiln/Operate/A read-only flag of Waffle',
  setup: withOperate('running'),
  play: async ({ env, step }: PlayContext) => {
    const inspector = new FlagInspectorHarness(env)
    await step('A click on the flag of Waffle selects its row', async () => {
      await new OperateHarness(env).selectFlag('flag:checkout.v2')
      await new OperateHarness(env).selectedFlag.should.equal('flag:checkout.v2')
    })
    await step('The inspector has the source, the state and who gets it', async () => {
      await inspector.head.should.equal('Waffle · production')
      await inspector.state.should.equal('On for 25%')
      await inspector.who.should.equal('25% of users')
    })
    await step('The inspector has the note and the link, and no control', async () => {
      await inspector.note.should.contain('Change this flag in the Django admin')
      await inspector.providerLink.should.contain('Open in Django admin')
      await inspector.controls.should.eql([])
    })
  },
}

export const template = <template><OperateStage /></template>
