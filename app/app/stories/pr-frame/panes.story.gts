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
 * FR-25: #226 at 626 CSS px, the inner screen of the iPhone Duo. The inspector has no room, so
 * link chips take its place.
 */
export const story = {
  name: 'Kiln/PrFrame/#226 Two panes',
  setup: withPr(model.ref),
  parameters: { viewport: 'tablet' },
  play: async ({ env, step }: PlayContext) => {
    const frame = new PrFrameHarness(env)
    await step('The frame has the layout of two panes', () => frame.layout.should.equal('panes'))
    await step('The chips take the place of the inspector', () =>
      frame.chips.should.eql(['LAT-42', 'WI-8', 'ADR-0003']),
    )
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story kiln-story-panes'><PrFrameView @model={{model}} /></div>
</template>
