import type { PlayContext } from '@jig-ts/harnessed'
import { IssuePanelHarness } from '@kiln/test-support'
import { withIssues } from 'kiln/stories/seed'
import IssuesStage from 'kiln/stories/issues/issues-stage'

/** Tracker WI-13, FR-9: HAR-67 waits in triage with no estimate. Benchdog filed it. */
export const story = {
  name: 'Kiln/Issues/An issue in triage',
  setup: withIssues({ select: 67, forecast: true }),
  play: async ({ env, step }: PlayContext) => {
    const panel = new IssuePanelHarness(env)
    await step('The panel asks for an estimate', () =>
      panel.hint.should.equal('Set an estimate to put this issue in the forecast.'),
    )
    await step('The activity names Benchdog', () =>
      panel.activity.should.eql(['2 h ago benchdog made the issue']),
    )
  },
}

export const template = <template><IssuesStage /></template>
