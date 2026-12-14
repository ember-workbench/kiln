import type { PlayContext } from '@jig-ts/harnessed'
import { FilesHarness, PrFrameHarness } from '@kiln/test-support'
import PrFrameView from 'kiln/components/pr-frame/index'
import { withPr } from 'kiln/stories/seed'
import { Tab } from 'kiln/enums'

const model = {
  ref: { owner: 'joegaudet', repo: 'ember-lattice', number: 226 },
  tab: Tab.Files,
}

/**
 * FR-24: Files changed of #226 at 390 CSS px. The file list is a menu over the unified diff, and
 * link chips take the place of the inspector.
 */
export const story = {
  name: 'Kiln/PrFrame/#226 Files changed, phone',
  setup: withPr(model.ref),
  parameters: { viewport: 'phone' },
  play: async ({ env, step }: PlayContext) => {
    const frame = new PrFrameHarness(env)
    await step('The chips take the place of the inspector', () =>
      frame.chips.should.eql(['LAT-42', 'WI-8', 'ADR-0003']),
    )
    await step('The file list is a menu', () => new FilesHarness(env).treeIsMenu.should.equal(true))
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story kiln-story-phone'><PrFrameView @model={{model}} /></div>
</template>
