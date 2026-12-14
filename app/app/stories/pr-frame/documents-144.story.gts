import type { PlayContext } from '@jig-ts/harnessed'
import { PrFrameHarness } from '@kiln/test-support'
import PrFrameView from 'kiln/components/pr-frame/index'
import { stack5Host, withPr } from 'kiln/stories/seed'
import { Tab } from 'kiln/enums'

const model = {
  ref: { owner: 'joegaudet', repo: 'harnessed', number: 144 },
  tab: Tab.Documents,
}

/**
 * FR-17 of the Kiln plan, board PullRequest: the Documents tab of #144. The pages of its links
 * (the PRD of WI-3 and ADR-0011), then the report page of each polish round. A report opens in
 * Kiln; another page opens on the web until the document frame of WI-5.
 */
export const story = {
  name: 'Kiln/PrFrame/#144 Documents',
  setup: withPr(model.ref, () => stack5Host()),
  play: async ({ env, step }: PlayContext) => {
    const frame = new PrFrameHarness(env)
    await step('The tab counts the pages of the pull request', () =>
      frame.selectedTab.should.equal('Documents 5'),
    )
    await step('The pages of its links come first, then the polish reports', () =>
      frame.documents.should.eql([
        'Pages of its links Playwright driver docs/prd/2026-12-01-playwright-driver/index.html',
        'Pages of its links Drivers implement one interface docs/adr/0011-drivers-implement-one-interface/index.html',
        'Polish reports Round 1 docs/quality/2026-12-04-feat-playwright-driver/index.html',
        'Polish reports Round 2 docs/quality/2026-12-05-feat-playwright-driver/index.html',
        'Polish reports Round 3 docs/quality/2026-12-06-feat-playwright-driver/index.html',
      ]),
    )
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'><PrFrameView @model={{model}} /></div>
</template>
