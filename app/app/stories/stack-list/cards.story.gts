import type { PlayContext } from '@jig-ts/harnessed'
import { StackListHarness } from '@kiln/test-support'
import { withList } from 'kiln/stories/seed'
import ListStage from './list-stage.gts'
import { View } from 'kiln/enums'

/** FR-6, board Main: each card has the header of the board, and the rail ends with its base. */
export const story = {
  name: 'Kiln/StackList/Cards',
  setup: withList(),
  play: async ({ env, step }: PlayContext) => {
    const cards = new StackListHarness(env).cards
    await step('A card says what the pull request waits for, and its checks', async () => {
      await cards.head(229).should.equal('To review 1 failing +10 −2 joegaudet · 4 h ago')
    })
    await step('The foot of the rail names the restack need', async () => {
      await cards.railFoot.should.equal('main at 3e9f0c2 · #226 needs a restack')
    })
  },
}

export const template = <template><ListStage @view={{View.Cards}} /></template>
