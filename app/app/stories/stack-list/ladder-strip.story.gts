import type { PlayContext } from '@jig-ts/harnessed'
import { StackListHarness } from '@kiln/test-support'
import { stack5Host, withList } from 'kiln/stories/seed'
import ListStage from './list-stage.gts'
import { View } from 'kiln/enums'

/**
 * FR-14 and FR-15: the ladder strip of each card of Stack #5 of joegaudet/harnessed, as board Main
 * of the design canvas draws it. #144 is up to date after 3 rounds, #142 has 2 commits after its
 * round, and #145 has no round.
 */
export const story = {
  name: 'Kiln/StackList/Ladder strip',
  setup: withList(() => stack5Host()),
  play: async ({ env, step }: PlayContext) => {
    const cards = new StackListHarness(env).cards
    await step('An up-to-date ladder has a bar for each round and "Open the ladder"', async () => {
      await cards.ladder(144).should.eql({
        rounds: '3 rounds · level medium',
        status: 'Up to date at a1c9e02',
        bars: ['52 Round 1 3 open', '89 Round 2 1 open', '100 Round 3 None open'],
        health: 'Health 36 → 100 +64',
        open: '0 open',
        action: 'Open the ladder',
      })
    })
    await step('A stale ladder says Stale, has a due round and "Run round 2"', async () => {
      await cards.ladder(142).should.eql({
        rounds: '1 round · level medium',
        status: 'Stale: 2 commits after round 1',
        bars: ['84 Round 1 1 open', '? Round 2 Due'],
        health: 'Health 79 → 84 +5',
        open: '1 open',
        action: 'Run round 2',
      })
    })
    await step('A branch with no round has the box with the command', async () => {
      await cards
        .noRounds(145)
        .should.equal(
          'No rounds yet. Run polish-once on feat/playwright-fixtures to start the ladder.',
        )
    })
  },
}

export const template = <template><ListStage @view={{View.Cards}} /></template>
