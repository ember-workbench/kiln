import type { PlayContext } from '@jig-ts/harnessed'
import { ChecksHarness } from '@kiln/test-support'
import PrFrameView from 'kiln/components/pr-frame/index'
import { withPr } from 'kiln/stories/seed'
import { Tab } from 'kiln/enums'

const model = {
  ref: { owner: 'joegaudet', repo: 'ember-lattice', number: 229 },
  tab: Tab.Checks,
}

/**
 * FR-11: the checks of #229. The failed job is open, with its annotation and the last 200 lines
 * of its log, which the desktop reads.
 */
export const story = {
  name: 'Kiln/PrFrame/#229 Checks',
  setup: withPr(model.ref),
  play: async ({ env, step }: PlayContext) => {
    const checks = new ChecksHarness(env)
    await step('The failed job shows the end of its log', async () => {
      const failed = await checks.job('test (chrome)')
      await failed.log.should.include('##[error]Process completed with exit code 1.')
    })
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'><PrFrameView @model={{model}} /></div>
</template>
