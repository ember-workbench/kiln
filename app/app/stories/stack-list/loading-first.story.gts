import type { PlayContext } from '@jig-ts/harnessed'
import { InspectorSkeletonHarness, StackListHarness } from '@kiln/test-support'
import { withFirstRead } from 'kiln/stories/seed'
import ListStage from './list-stage.gts'

/**
 * Board Loading A: the first visit. Kiln reads the list for the first time, so the list and the
 * inspector show skeleton bars, and Refresh is disabled.
 */
export const story = {
  name: 'Kiln/StackList/Loading A',
  setup: withFirstRead(),
  play: async ({ env, step }: PlayContext) => {
    const list = new StackListHarness(env)
    await step('The list shows two groups of skeleton rows', () =>
      list.skeleton.rows.should.eql([4, 2]),
    )
    await step('A screen reader hears the status', () =>
      list.skeleton.status.should.equal('Kiln reads your pull requests from GitHub.'),
    )
    await step('Refresh is disabled', () => list.refreshDisabled.should.equal(true))
    await step('The inspector shows three skeleton cards', () =>
      new InspectorSkeletonHarness(env).cards.should.equal(3),
    )
  },
}

export const template = <template><ListStage /></template>
