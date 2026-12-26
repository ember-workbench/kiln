import { tracked } from '@glimmer/tracking'
import type Owner from '@ember/owner'
import type { PlayContext } from '@jig-ts/harnessed'
import { harnessedReportPage } from '@kiln/host'
import { PolishReportHarness } from '@kiln/test-support'
import PolishReport, { scriptless } from 'kiln/components/polish-report'
import { loadPolishReport, type PolishReportModel } from 'kiln/routes/polish-report'
import type PrFrameService from 'kiln/services/pr-frame'
import type StackListService from 'kiln/services/stack-list'
import { stack5Host, withList } from 'kiln/stories/seed'

/** The model of the story: the route reads it in the setup. */
class Holder {
  @tracked model: PolishReportModel | null = null
}
const holder = new Holder()

/**
 * FR-16, board PolishReport: the report of round 3 of #144 of joegaudet/harnessed. Kiln reads the
 * recorded report page from the quality folder of the knowledge base and shows it in a sandboxed
 * frame, with the crumbs, the round switch, "Back to the Polish tab" and the sandbox note.
 */
export const story = {
  name: 'Kiln/PolishReport/#144 round 3',
  setup: async (context: { owner: object }) => {
    await withList(() => stack5Host())(context)
    const owner = context.owner as Owner
    holder.model = await loadPolishReport(
      owner.lookup('service:stack-list') as StackListService,
      owner.lookup('service:pr-frame') as PrFrameService,
      {
        owner: 'joegaudet',
        repo: 'harnessed',
        number: '144',
        round: '3',
      },
    )
  },
  play: async ({ env, step }: PlayContext) => {
    const report = new PolishReportHarness(env)
    await step('The crumbs lead back to the repo, the stack and the Polish tab', () =>
      report.crumbs.should.eql([
        'harnessed',
        'Stack #5',
        '#144 Add the Playwright driver',
        'Polish',
        'The report of round 3',
      ]),
    )
    await step('Round 3 is selected in the round switch', () =>
      report.selectedRound.should.equal('Round 3'),
    )
    await step('The frame allows nothing and shows the recorded report page', async () => {
      await report.frameSandbox.should.equal('')
      await report.frameDocument.should.equal(scriptless(harnessedReportPage(3)))
    })
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'>
    {{#if holder.model}}
      <PolishReport @model={{holder.model}} />
    {{/if}}
  </div>
</template>
