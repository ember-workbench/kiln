import type { PlayContext } from '@jig-ts/harnessed'
import { StackPageHarness } from '@kiln/test-support'
import StackPage from 'kiln/components/stack-page/index'
import { withStack5 } from 'kiln/stories/seed'

/**
 * FR-17 and FR-18, board Main: Stack #5 of joegaudet/harnessed. Its pull requests link the plan
 * "Playwright driver", so the page has its title, the header of board Main on each card, the rail
 * foot, the forecast of the plan in the Plan tile, and
 * the plan panel with the work items, the requirements and the decisions. The header offers
 * "Merge #141", the rail marks #144 in amber, and the switch shows Ladders, Graph or Tree.
 */
export const story = {
  name: 'Kiln/StackPage/Stack #5 with its plan',
  setup: withStack5(),
  play: async ({ env, step }: PlayContext) => {
    const page = new StackPageHarness(env)
    await step('The name of the stack is the title of its PRD', async () => {
      await page.title.should.equal('Playwright driver')
    })
    await step('The Plan tile gives the forecast of the plan', async () => {
      await page.tiles.should.contain('Plan 1 to 3 weeks most likely 1.5')
    })
    await step(
      'The header of each card has the state, the checks, the lines and the author',
      async () => {
        await page.heads.should.contain('Re-review 1 failing +236 −71 dokafor · 19 h ago')
      },
    )
    await step('The foot of the rail names the base at its tip', async () => {
      await page.railFoot.should.equal('main at 3e9f0c2 · the stack needs no restack')
    })
    await step('The requirements have the state of their pull request', async () => {
      await page.coverage.should.equal('7 of 9 covered')
      await page.waiting.should.equal('FR-8 and FR-9 wait on WI-5.')
    })
    await step('A work item with a change request waits for a re-review', async () => {
      await page.workItems.should.contain('WI-2 The driver interface #142 Re-review')
    })
    await step('The bottom pull request is ready to merge: the header offers Merge #141', () =>
      page.actions.should.eql(['Refresh', 'Open on GitHub', 'Merge #141']),
    )
    await step('The rail marks #144, the next pull request to review', () =>
      page.current.should.equal('3/4'),
    )
    await step('The PRD card has the status of the PRD page', () =>
      page.prdStatus.should.equal('Approved'),
    )
    await step('The switch shows the stack as ladders', () => page.view.should.equal('Ladders'))
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'>
    <StackPage @repo='joegaudet/harnessed' @number={{5}} />
  </div>
</template>
