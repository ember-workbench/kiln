import type { PlayContext } from '@jig-ts/harnessed'
import { PrFrameHarness } from '@kiln/test-support'
import PrFrameView from 'kiln/components/pr-frame/index'
import { withPr } from 'kiln/stories/seed'
import { Tab } from 'kiln/enums'

const model = {
  ref: { owner: 'joegaudet', repo: 'ember-lattice', number: 226 },
  tab: Tab.Conversation,
}

/**
 * FR-9: #226 in the PR frame. The header says "stack #12 · 2 of 4", with its state and its checks.
 * The rail has the four pull requests of the stack, and the plan panel has the links of FR-7.
 */
export const story = {
  name: 'Kiln/PrFrame/#226 Conversation',
  setup: withPr(model.ref),
  play: async ({ env, step }: PlayContext) => {
    const frame = new PrFrameHarness(env)
    await step('The header has the place in the stack', () =>
      frame.position.should.equal('stack #12 · 2 of 4'),
    )
    await step('The rail marks #226 as the current page', () =>
      frame.railCurrent.should.equal('#226'),
    )
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'><PrFrameView @model={{model}} /></div>
</template>
