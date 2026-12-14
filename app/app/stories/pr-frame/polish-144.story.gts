import type { PlayContext } from '@jig-ts/harnessed'
import { PrFrameHarness } from '@kiln/test-support'
import PrFrameView from 'kiln/components/pr-frame/index'
import { stack5Host, withPr } from 'kiln/stories/seed'
import { Tab } from 'kiln/enums'

const model = {
  ref: { owner: 'joegaudet', repo: 'harnessed', number: 144 },
  tab: Tab.Polish,
}

/**
 * FR-16 and FR-27, board PullRequest: the Polish tab of #144 of joegaudet/harnessed. Three round
 * cards, newest first; round 3 shows its health, the count of its findings, each finding, "Open
 * the report", "Copy the team link" and the place of the report in the knowledge base. The Gates
 * tile comes from the marker review of the round. The rail has a mini ladder for each pull
 * request, the link over the frame names the stack and its plan, and the plan panel shows the
 * acceptance criteria of WI-3.
 */
export const story = {
  name: 'Kiln/PrFrame/#144 Polish',
  setup: withPr(model.ref, () => stack5Host()),
  play: async ({ env, step }: PlayContext) => {
    const tab = new PrFrameHarness(env).polishTab
    await step('The round cards are newest first', () =>
      tab.rounds.should.eql(['Round 3', 'Round 2', 'Round 1']),
    )
    await step('Round 3 goes from 89 to 100, and fixed its 2 findings', async () => {
      await tab.health.should.equal('89 → 100 +11')
      await tab.tally.should.equal('2 · 0 · 0')
      await tab.gates.should.equal('Gates 3 ran pnpm lint · pnpm typecheck · pnpm test')
    })
    const frame = new PrFrameHarness(env)
    await step('The rail names the stack and counts its pull requests', () =>
      frame.railTitle.should.equal('Stack #5 · 4 pull requests'),
    )
    await step('The rail shows a mini ladder for each pull request', async () => {
      await frame.railLadder(144).should.eql(['100 · 3 rounds', 3])
      await frame.railLadder(142).should.eql(['84 · stale', 1])
      await frame.railLadder(145).should.eql(['Not polished', 0])
    })
    await step('The link over the frame names Stack #5 and its plan', () =>
      frame.stackLink.should.equal('Stack #5 · Playwright driver'),
    )
    await step('The plan panel shows the criteria of FR-3, FR-4, FR-6 and NFR-2', () =>
      frame.criteria.should.have.length(4),
    )
    await step('Each criterion names its test, or says that it has none', () =>
      frame.criteriaTests.should.eql([
        'driver.test.ts',
        'trace.test.ts',
        'No test yet',
        'No test yet',
      ]),
    )
    await step(
      'The head says the state, the branches and the checks of board PullRequest',
      async () => {
        await frame.state.should.equal('To review')
        await frame.checksLine.should.equal('12 checks passed')
      },
    )
    await step('The report is in the knowledge base', () =>
      tab.reportNote.should.contain('docs/quality/2026-12-06-feat-playwright-driver'),
    )
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'><PrFrameView @model={{model}} /></div>
</template>
