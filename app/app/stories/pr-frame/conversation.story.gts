import type { PlayContext } from '@jig-ts/harnessed'
import { PrFrameHarness, PrInspectorHarness } from '@kiln/test-support'
import PrFrameView from 'kiln/components/pr-frame/index'
import { withPr } from 'kiln/stories/seed'
import { Tab } from 'kiln/enums'

const model = {
  ref: { owner: 'joegaudet', repo: 'ember-lattice', number: 226 },
  tab: Tab.Conversation,
}

/**
 * FR-9, board Main: #226 in the PR frame. The toolbar has the crumbs and the place "2 of 4". The
 * header has the signals as pills, and the inspector has the tabs Plan, Review and Details.
 */
export const story = {
  name: 'Kiln/PrFrame/#226 Conversation',
  setup: withPr(model.ref),
  play: async ({ env, step }: PlayContext) => {
    const frame = new PrFrameHarness(env)
    await step('The toolbar has the crumbs and the place in the stack', async () => {
      await frame.crumbs.should.eql([
        'ember-lattice',
        'Stack #12',
        '#226 Port the virtualizer test file',
      ])
      await frame.position.should.equal('2 of 4')
    })
    await step('The inspector has the tabs of board Main', () =>
      new PrInspectorHarness(env).tabs.should.eql(['Plan', 'Review', 'Details']),
    )
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'><PrFrameView @model={{model}} /></div>
</template>
