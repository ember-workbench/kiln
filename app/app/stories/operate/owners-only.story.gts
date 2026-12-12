import type { PlayContext } from '@jig-ts/harnessed'
import { OperateHarness } from '@kiln/test-support'
import { withOperate } from 'kiln/stories/seed'
import OperateStage from 'kiln/stories/operate/operate-stage'

/** Tracker FR-3: a user who is not an owner sees "Owners only" and no flag. */
export const story = {
  name: 'Kiln/Operate/Owners only',
  setup: withOperate('not-owner'),
  play: async ({ env, step }: PlayContext) => {
    const page = new OperateHarness(env)
    await step('The page says Owners only', () => page.empty.should.contain('Owners only'))
    await step('The page has no flag', () => page.eyebrow.should.equal(''))
  },
}

export const template = <template><OperateStage /></template>
