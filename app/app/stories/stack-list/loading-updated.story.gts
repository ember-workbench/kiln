import type { PlayContext } from '@jig-ts/harnessed'
import { StackListHarness } from '@kiln/test-support'
import { View } from 'kiln/enums'
import { withLastList } from 'kiln/stories/seed'
import ListStage from './list-stage.gts'

/** Board Loading B after the update: the list changed in place, and the toolbar says so. */
export const story = {
  name: 'Kiln/StackList/Loading B, updated',
  setup: withLastList('updated'),
  play: async ({ env, step }: PlayContext) => {
    const list = new StackListHarness(env)
    await step('The toolbar says that the list is new', () =>
      list.state.status.should.equal('Updated just now'),
    )
    await step('The bar under the toolbar stops', () => list.progress.should.equal(false))
  },
}

export const template = <template><ListStage @view={{View.Cards}} /></template>
