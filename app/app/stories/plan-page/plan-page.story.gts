import type { PlayContext } from '@jig-ts/harnessed'
import { PlanPageHarness } from '@kiln/test-support'
import PlanPage from 'kiln/components/plan-page/index'
import { polishHost, withPlan } from 'kiln/stories/seed'
import WithPlanStick from 'kiln/stories/plan-page/plan-stick'

/**
 * FR-19: the Plan page of the Lattice plan. Each work item shows its pull requests, and each
 * pull request with a polish round shows its ladder. The requirements and the decisions come
 * from the PRD page.
 */
export const story = {
  name: 'Kiln/PlanPage/Lattice plan',
  setup: withPlan('ember-workbench/ember-lattice', 'prd/2026-12-01-lattice-plan', () =>
    polishHost(),
  ),
  play: async ({ env, step }: PlayContext) => {
    const page = new PlanPageHarness(env)
    await step('The title is the title of the PRD', async () => {
      await page.title.should.equal('Lattice plan')
    })
    await step('Each work item shows its pull requests and their ladders', async () => {
      await page.items.should.eql([
        { title: 'WI-7 Add the virtual package', prs: ['#224'], ladders: 0 },
        { title: 'WI-8 Port the virtualizer tests', prs: ['#229', '#226'], ladders: 2 },
      ])
    })
    await step('Each requirement shows its work items and pull requests', async () => {
      await page.requirements.should.eql([
        'FR-1 The grid renders only the rows in view & a buffer. WI-7 #224 Ready to merge No rounds',
        'FR-3 The tests of the old virtualizer pass on the new one. WI-8 #229 To review #226 Approved 74 · stale, 1 open 81 · restacked, 1 open',
        'NFR-1 A scroll of 10,000 rows keeps 60 frames a second. WI-8 #229 To review #226 Approved 74 · stale, 1 open 81 · restacked, 1 open',
      ])
    })
    await step('The decisions show', async () => {
      await page.decisions.should.eql([
        'ADR-0003 Port the tests first In #226 and #229.',
        'DEC-2 Port the tests first Covers FR-3. In #226 and #229.',
      ])
    })
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'>
    <WithPlanStick as |stick|>
      <PlanPage
        @repo='ember-workbench/ember-lattice'
        @planKey='prd/2026-12-01-lattice-plan'
        @stick={{stick}}
      />
    </WithPlanStick>
  </div>
</template>
