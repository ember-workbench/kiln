import type { PlayContext } from '@jig-ts/harnessed'
import { PrFrameHarness, PrInspectorHarness } from '@kiln/test-support'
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
 * tile comes from the marker review of the round. The crumbs of the toolbar name the stack,
 * and the Plan tab of the inspector has the links of WI-3.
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
    await step('The crumbs name the repo, Stack #5 and #144', () =>
      frame.crumbs.should.eql(['harnessed', 'Stack #5', '#144 Add the Playwright driver']),
    )
    await step('The Plan tab of the inspector has WI-3', () =>
      new PrInspectorHarness(env).plan.should.eql([
        ['Issue', 'HAR-62 from the description: "Fixes HAR-62"'],
        ['Work item', 'WI-3 The Playwright driver in the PRD Playwright driver'],
        ['Covers', 'FR-3, FR-4, FR-6, NFR-2'],
        ['ADRs', 'ADR-0011 Drivers implement one interface'],
        ['Epic', 'https://linear.app/workbench/issue/HAR-58'],
      ]),
    )
    await step('The report is in the knowledge base', () =>
      tab.reportNote.should.contain('docs/quality/2026-12-06-feat-playwright-driver'),
    )
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'><PrFrameView @model={{model}} /></div>
</template>
