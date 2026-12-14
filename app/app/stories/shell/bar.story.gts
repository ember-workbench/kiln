import type { PlayContext } from '@jig-ts/harnessed'
import { ShellHarness } from '@kiln/test-support'
import BarSearch from 'kiln/components/bar-search'
import KilnNav from 'kiln/components/kiln-nav'
import RepoPicker from 'kiln/components/repo-picker'
import { harnessedInsightsHost, withList } from 'kiln/stories/seed'
import { listAnswer, harnessedInsightNodes } from '@kiln/host'

/**
 * Board Bar of the joined design: the nav with the count of the review requests, the repo picker
 * and the search of the pull requests and the plans of the list. The acceptance tests open the
 * search: a modal dialog makes the rest of the story inert for the audit.
 */
export const story = {
  name: 'Kiln/Shell/Bar',
  setup: withList(() =>
    harnessedInsightsHost().respond(
      'KilnList',
      listAnswer(harnessedInsightNodes(), { reviews: 2 }),
    ),
  ),
  play: async ({ env, step }: PlayContext) => {
    const shell = new ShellHarness(env)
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
    <header class='kiln-bar' data-test-kiln-bar>
      <span class='kiln-brand'>Kiln</span>
      <KilnNav />
      <span class='kiln-bar-tools'>
        <RepoPicker />
        <BarSearch />
      </span>
    </header>
  </div>
</template>
