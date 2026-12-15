import type { PlayContext } from '@jig-ts/harnessed'
import { StackListHarness } from '@kiln/test-support'
import { View } from 'kiln/enums'
import { withLastList } from 'kiln/stories/seed'
import ListStage from './list-stage.gts'

/**
 * Board Loading B: a repeat visit. The last list of the account shows at once from the cache,
 * the toolbar says when Kiln read it, and a bar of 2 px runs under the toolbar while Kiln updates
 * it.
 */
export const story = {
  name: 'Kiln/StackList/Loading B',
  setup: withLastList('updating'),
  play: async ({ env, step }: PlayContext) => {
    const list = new StackListHarness(env)
    await step('The last list shows', () => list.prs.count.should.equal(4))
    await step('The toolbar says when Kiln read it', () =>
      list.state.status.should.equal('From 8:02 AM · Kiln updates the list'),
    )
    await step('The bar under the toolbar runs', () => list.progress.should.equal(true))
  },
}

export const template = <template><ListStage @view={{View.Cards}} /></template>
