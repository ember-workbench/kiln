import type { PlayContext } from '@jig-ts/harnessed'
import { IssuePanelHarness, IssuesHarness, NewIssueHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/**
 * Board Issues: the button "New issue" of the toolbar. The dialog asks for a title. The new issue
 * goes to Triage with no estimate, and its panel opens in the inspector.
 */
export const story = {
  name: 'Kiln/Issues/A new issue',
  setup: withIssues(),
  play: async ({ env, step }: PlayContext) => {
    const page = new IssuesHarness(env)
    const panel = new IssuePanelHarness(env)
    await step('A title of spaces makes no issue, and the dialog says why', async () => {
      await page.newIssue('   ')
      await new NewIssueHarness(env).error.should.equal('Give the issue a title.')
    })
    await step('A title makes the issue in Triage, and its panel opens', async () => {
      const dialog = new NewIssueHarness(env)
      await dialog.fillTitle('Cache the browsers')
      await dialog.create()
      await panel.title.should.equal('Cache the browsers')
      await panel.key.should.equal('HAR-new')
      await page.groups.should.contain('Triage 2, with no estimate')
    })
  },
}

export const template = <template><IssuesStage /></template>
