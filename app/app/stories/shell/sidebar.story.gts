import type { PlayContext } from '@jig-ts/harnessed'
import { ShellHarness, SidebarHarness } from '@kiln/test-support'
import KilnSidebar from 'kiln/components/sidebar'
import { harnessedInsightsHost, withList } from 'kiln/stories/seed'
import { listAnswer, harnessedInsightNodes } from '@kiln/host'

/**
 * Board Sidebar: the head with the mark, the name, the account and the collapse button, the search,
 * the nav with the counts, the tree of the stacks, and the foot with the settings and the theme.
 */
export const story = {
  name: 'Kiln/Shell/Sidebar',
  setup: withList(() =>
    harnessedInsightsHost().respond(
      'KilnList',
      listAnswer(harnessedInsightNodes(), { reviews: 2, inbox: 3 }),
    ),
  ),
  play: async ({ env, step }: PlayContext) => {
    const shell = new ShellHarness(env)
    await step('The head has the name of the brand', () => shell.brand.should.equal('Kiln'))
    await step('The nav has the counts of the Inbox and of the review requests', () =>
      shell.nav.should.eql(['Stacks', 'Inbox 3', 'Review requests 2']),
    )
    await step('The tree has the stack of the list', () =>
      new SidebarHarness(env).tree.should.eql([
        'joegaudet/harnessed 1 stack',
        'Stack #5 4 into main',
        '4/4 #145 Add the Playwright fixtures ◌',
        '3/4 #144 Add the Playwright driver ✓',
        '2/4 #142 Add the driver interface ✕',
        '1/4 #141 Extract the runner ✓',
        '#147 Coder insights: no console.log in src ✓',
      ]),
    )
    await step('The search field has its text', () =>
      shell.searchLabel.should.equal('Search pull requests ⌘K'),
    )
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story' data-test-kiln-shell>
    <nav aria-label='Kiln' class='kiln-sidebar' data-test-kiln-sidebar>
      <div class='kiln-sidebar-inner'><KilnSidebar /></div>
    </nav>
  </div>
</template>
