import type { PlayContext } from '@jig-ts/harnessed'
import { PlanPageHarness, StickInspectorHarness } from '@kiln/test-support'
import PlanPage from 'kiln/components/plan-page/index'
import { withStack5 } from 'kiln/stories/seed'
import WithPlanStick from 'kiln/stories/plan-page/plan-stick'

const PLAN = 'prd/2026-12-01-playwright-driver'

/**
 * The board Plan of the design canvas: the plan "Playwright driver" of Stack #5 of
 * joegaudet/harnessed, with the forecast of the history of HAR, the story stick with WI-3
 * selected, and the work items with their pull requests and ladders.
 */
export const story = {
  name: 'Kiln/PlanPage/Playwright driver',
  // Stack #5 links this plan, so the setup reads its PRD page with the stack.
  setup: withStack5(),
  play: async ({ env, step }: PlayContext) => {
    const page = new PlanPageHarness(env)
    await step('The head has the status of the PRD page, its owner and its last update', () =>
      page.overline.should.equal('Product requirements Approved Joe Gaudet · updated 2026-12-03'),
    )
    await step('The forecast says when what is left lands', async () => {
      await page.forecast.should.equal('What is left lands in 1 to 3 weeks, most likely 1.5.')
      await page.chances.should.eql([
        'Within 1 week 10%',
        'Within 2 weeks 67%',
        'Within 3 weeks 90%',
      ])
    })
    await step('The selected bar links to its issue', async () => {
      await new StickInspectorHarness(env).issueLink.should.equal('Open HAR-62')
    })
    await step('Each work item card gives its pull request on one line', async () => {
      const wi3 = await page.item('WI-3')
      await wi3.lines.should.eql(['#144 To review'])
      await wi3.ladderLines.should.eql(['100 after 3 rounds'])
    })
    await step('The requirements table gives the health of each pull request', async () => {
      await page.requirements.should.contain(
        'FR-1 The runner starts one browser for a suite and stops it when the suite ends. WI-1 #141 Ready to merge 86 · none open',
      )
    })
    await step('Each section gives its note, with the counts of the plan', async () => {
      await page.notes.should.contain('Each one is one pull request. 4 of 5 have one.')
      await page.notes.should.contain('7 of 9 FRs and 3 of 3 NFRs have a pull request.')
    })
    await step(
      'The decisions have the ADRs of the pull requests, and what each one covers',
      async () => {
        await page.decisions.should.contain(
          'ADR-0011 Drivers implement one interface In #142 and #144.',
        )
        await page.decisions.should.contain(
          'DEC-1 Three browsers from the first release Covers FR-3.',
        )
      },
    )
    await step('The polish ladders of the plan give a row for each pull request', async () => {
      await page.polishLadders.should.eql([
        {
          name: 'WI-1 The runner, on its own',
          about: '#141 · level low · Up to date at 7d20b1e',
          health: '71 → 86 +15 None open',
        },
        {
          name: 'WI-2 The driver interface',
          about: '#142 · level medium · Stale: 2 commits after round 1',
          health: '79 → 84 +5 Stale · 1 open',
        },
        {
          name: 'WI-3 The Playwright driver',
          about: '#144 · level medium · Up to date at a1c9e02',
          health: '36 → 100 +64 None open',
        },
        { name: 'WI-4 The fixtures', about: '#145 · Draft', health: 'Not polished yet No rounds' },
      ])
    })
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'>
    <WithPlanStick @item='WI-3' as |stick|>
      <PlanPage @repo='joegaudet/harnessed' @planKey={{PLAN}} @stick={{stick}} />
    </WithPlanStick>
  </div>
</template>
