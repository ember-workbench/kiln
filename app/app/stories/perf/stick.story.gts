import type { PlayContext } from '@jig-ts/harnessed'
import { TimelineHarness } from '@ember-lattice/test-support'
import { perfStick } from 'kiln/stories/seed'
import StickStage from 'kiln/stories/stick/stick-stage'

/**
 * Tracker NFR-1: the stick of a plan of 1,000 work items. `scripts/perf.mjs` measures the time
 * from the mark to the first draw of the bars, and to the range from the Web Worker.
 */
export const story = {
  name: 'Kiln/Perf/Story stick, 1,000 work items',
  setup: perfStick(),
  play: async ({ env, step }: PlayContext) => {
    const bars = TimelineHarness.named(env, 'The story stick of The perf plan')
    await step('The stick draws the bars near the view', () => bars.barCount.should.be.above(0))
  },
}

export const template = <template><StickStage @plan='2026-12-06-perf-plan' /></template>
