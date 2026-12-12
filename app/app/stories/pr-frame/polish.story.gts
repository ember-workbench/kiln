import type { PlayContext } from '@jig-ts/harnessed'
import { PrFrameHarness } from '@kiln/test-support'
import PrFrameView from 'kiln/components/pr-frame/index'
import { polishHost, withPr } from 'kiln/stories/seed'
import { Tab } from 'kiln/enums'

const model = {
  ref: { owner: 'joegaudet', repo: 'ember-lattice', number: 226 },
  tab: Tab.Polish,
}

/**
 * FR-16 and FR-24 of the ladders and insights PRD: the Polish tab of #226. The rounds are a
 * vertical tab list, newest first. Round 2 shows its findings. #226 is evidence of the Coder
 * insights group dialog-focus-return, so the tab shows the hint.
 */
export const story = {
  name: 'Kiln/PrFrame/#226 Polish',
  setup: withPr(model.ref, () => polishHost()),
  play: async ({ env, step }: PlayContext) => {
    const tab = new PrFrameHarness(env).polishTab
    await step('The rounds are newest first', () => tab.rounds.should.eql(['Round 2', 'Round 1']))
    await step('Round 2 is selected, with its 2 findings', () => tab.findings.should.have.length(2))
    await step('The hint names the group', () =>
      tab.hint.should.contain('came back in 3 other pull requests'),
    )
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'><PrFrameView @model={{model}} /></div>
</template>
