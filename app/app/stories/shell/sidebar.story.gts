import type { PlayContext } from '@jig-ts/harnessed'
import { ShellHarness } from '@kiln/test-support'
import KilnSidebar from 'kiln/components/sidebar'
import { harnessedInsightsHost, withList } from 'kiln/stories/seed'
import { listAnswer, harnessedInsightNodes } from '@kiln/host'

/**
 * Board Sidebar: the head with the mark, the name and the collapse button, the nav with the count
 * of the review requests, the repo picker and the search of the list.
 */
export const story = {
  name: 'Kiln/Shell/Sidebar',
  setup: withList(() =>
    harnessedInsightsHost().respond(
      'KilnList',
      listAnswer(harnessedInsightNodes(), { reviews: 2 }),
    ),
  ),
  play: async ({ env, step }: PlayContext) => {
    const shell = new ShellHarness(env)
    await step('The head has the name of the brand', () => shell.brand.should.equal('Kiln'))
    await step('Review requests has the count of the review requests', () =>
      shell.nav.should.eql(['Stacks', 'Review requests 2', 'Plans', 'Insights']),
    )
    await step('The repo picker names the repo of the list', () =>
      shell.repo.should.equal('joegaudet/harnessed'),
    )
    await step('The search button has its name', () =>
      shell.searchLabel.should.equal('Search pull requests, plans and pages'),
    )
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story' data-test-kiln-shell>
    <nav aria-label='Kiln' class='kiln-sidebar' data-test-kiln-sidebar>
      <KilnSidebar />
    </nav>
  </div>
</template>
