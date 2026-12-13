import type { PlayContext } from '@jig-ts/harnessed'
import { CoderInsightsHarness } from '@kiln/test-support'
import CoderInsights from 'kiln/components/coder-insights/index'
import { withInsights } from 'kiln/stories/seed'
import { insightsHost, REPO } from './hosts.ts'

/**
 * FR-23, board InsightsCoder: the Coder insights screen of ember-workbench/harnessed. The draft #147 of
 * the list sets its group to Open. The Check card is open, with its findings and its replay.
 */
export const story = {
  name: 'Kiln/CoderInsights/Groups',
  setup: withInsights(REPO, insightsHost),
  play: async ({ env, step }: PlayContext) => {
    const screen = new CoderInsightsHarness(env)
    await step('The tabs and the tiles show the board words', async () => {
      await screen.tabs.should.eql(['Coder insights 4'])
      await screen.overline.should.equal('ember-workbench/harnessed · TEAM HAR')
    })
    await step('The open draft #147 sets its group to Open', async () => {
      await screen.stateOf('A console.log stays in src').should.equal('Open')
    })
    await step('The measured rule shows its change', async () => {
      const rule = await screen.group('Focus goes back to the button when a dialog closes')
      await rule.toggleText.should.equal('Show 3 findings')
    })
    await step('The Check card shows its replay', async () => {
      const check = await screen.group('A console.log stays in src')
      await check.replay.should.equal('Replay: 4 of 4 evidence lines flagged; 0 new hits on main.')
    })
    await step('The desktop app has the Run button and no PWA note', async () => {
      await screen.runNote.should.equal('')
      await screen.runButtons.should.equal(1)
    })
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'>
    <CoderInsights @repo={{REPO}} />
  </div>
</template>
