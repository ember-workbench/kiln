import type { PlayContext } from '@jig-ts/harnessed'
import { StackListHarness } from '@kiln/test-support'
import { View } from 'kiln/enums'
import ListStage from 'kiln/stories/stack-list/list-stage'
import { withList } from 'kiln/stories/seed'
import { insightsHost } from './hosts.ts'

/**
 * FR-25: harnessed has the new draft insight pull request #147, so the head of the
 * repo has the link to the Coder insights screen with the badge "1 insight" (board InsightsCoder).
 * TP-11: the repo has one header for its stack and #147, so the badge shows one time.
 */
export const story = {
  name: 'Kiln/CoderInsights/Badge in the list',
  setup: withList(insightsHost),
  play: async ({ env, step }: PlayContext) => {
    const list = new StackListHarness(env)
    await step('The header of the repo has the badge', async () => {
      await list.insightBadges.should.eql(['1 insight'])
    })
  },
}

export const template = <template><ListStage @view={{View.Cards}} /></template>
