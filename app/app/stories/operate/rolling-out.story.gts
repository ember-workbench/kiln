import type { PlayContext } from '@jig-ts/harnessed'
import { GridHarness } from '@ember-lattice/test-support'
import { OperateHarness } from '@kiln/test-support'
import { withOperate } from 'kiln/stories/seed'
import OperateStage from 'kiln/stories/operate/operate-stage'

/**
 * Tracker FR-3: an owner sees the Benchdog flags and the Waffle flags of the Operate board. The
 * rollout of driver.playwright is at 25%, and Kiln can step it or halt it.
 */
export const story = {
  name: 'Kiln/Operate/A rollout at 25%',
  setup: withOperate('running'),
  play: async ({ env, step }: PlayContext) => {
    const page = new OperateHarness(env)
    await step('The line over the title counts the flags of each source', () =>
      page.eyebrow.should.equal('BENCHDOG · 5 FLAGS · 1 ROLLOUT · WAFFLE · 3 FLAGS, READ ONLY'),
    )
    await step('The grid has the eight flags', () =>
      GridHarness.named(env, 'The flags').rowCount.should.equal(8),
    )
    await step('The rollout is at 25%, with its controls', async () => {
      await page.steps.should.contain('25% (now)')
      await page.controls.should.eql(['Step to 50%', 'Halt the rollout'])
    })
  },
}

export const template = <template><OperateStage /></template>
