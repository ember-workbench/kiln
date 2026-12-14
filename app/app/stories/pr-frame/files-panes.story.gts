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
 * FR-25: Files changed of #226 at 626 CSS px. The file list is next to the diff. The sidebar tree
 * of the shell takes the place of the stack rail.
 */
export const story = {
  name: 'Kiln/PrFrame/#226 Files changed, two panes',
  setup: withPr(model.ref),
  parameters: { viewport: 'tablet' },
  play: async ({ env, step }: PlayContext) => {
    const files = new FilesHarness(env)
    const frame = new PrFrameHarness(env)
    await step('The file list is next to the diff', async () => {
      await files.treeIsMenu.should.equal(false)
      await files.tree.should.have.length(7)
    })
    await step('The frame has the layout of two panes', () => frame.layout.should.equal('panes'))
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story kiln-story-panes'><PrFrameView @model={{model}} /></div>
</template>
