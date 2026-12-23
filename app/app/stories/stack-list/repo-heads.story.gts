import type { PlayContext } from '@jig-ts/harnessed'
import { StackListHarness } from '@kiln/test-support'
import { harnessedInsightsHost, withList } from 'kiln/stories/seed'
import ListStage from './list-stage.gts'
import { View } from 'kiln/enums'

/**
 * TP-11: the Cards view in the look of board Stacks. Stack #5 of harnessed and the single pull
 * request #147 share one header of their repo.
 */
export const story = {
  name: 'Kiln/StackList/Cards, one header for each repo',
  setup: withList(() => harnessedInsightsHost()),
  play: async ({ env, step }: PlayContext) => {
    const list = new StackListHarness(env)
    await step('The repo has one header for its stack and its single pull request', async () => {
      await list.repoHeads.should.eql([
        'joegaudet/harnessed 5 pull requests Coder insights 1 insight',
      ])
    })
  },
}

export const template = <template><ListStage @view={{View.Cards}} /></template>
