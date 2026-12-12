import type { PlayContext } from '@jig-ts/harnessed'
import { StackListHarness } from '@kiln/test-support'
import { polishHost, withList } from 'kiln/stories/seed'
import ListStage from './list-stage.gts'
import { View } from 'kiln/enums'

/**
 * FR-15: a ladder of a branch that moved onto a new base after its last round says Restacked and
 * has no due round. The board has no restacked card, so this story uses #226 of Stack #12.
 */
export const story = {
  name: 'Kiln/StackList/Ladder strip, restacked',
  setup: withList(() => polishHost()),
  play: async ({ env, step }: PlayContext) => {
    const cards = new StackListHarness(env).cards
    await step('A restacked ladder says Restacked, with no due round', async () => {
      await cards.ladder(226).should.eql({
        rounds: '2 rounds',
        status: 'Restacked after round 2',
        bars: ['72 Round 1 1 open', '81 Round 2 1 open'],
        health: 'Health 64 → 81 +17',
        open: '1 open',
        action: 'Open the ladder',
      })
    })
  },
}

export const template = <template><ListStage @view={{View.Cards}} /></template>
