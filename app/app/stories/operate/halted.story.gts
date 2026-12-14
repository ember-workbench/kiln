import type { PlayContext } from '@jig-ts/harnessed'
import { FlagInspectorHarness, OperateHarness } from '@kiln/test-support'
import { withOperate } from 'kiln/stories/seed'
import OperateStage from 'kiln/stories/operate/operate-stage'

/** Tracker FR-3: the rollout of driver.playwright halted at 25%. Kiln can start it again at 5%. */
export const story = {
  name: 'Kiln/Operate/A halted rollout',
  setup: withOperate('halted'),
  play: async ({ env, step }: PlayContext) => {
    const page = new OperateHarness(env)
    const inspector = new FlagInspectorHarness(env)
    await step('The chain shows the halt and the steps that it skipped', () =>
      inspector.steps.should.eql([
        '5% (done)',
        'Halted at 25% (halted)',
        '50% (skipped)',
        '100% (skipped)',
      ]),
    )
    await step('Kiln can start the rollout again at 5%', () =>
      inspector.controls.should.eql(['Start again at 5%']),
    )
    await step('Benchdog filed the halt in the team OPS (FR-19)', () =>
      page.filed.should.eql([
        'OPS-7 The rollout of driver.playwright halted: flake rate 3.1% Team OPS · priority Urgent · filed 10 min ago Triage',
        'OPS-4 Remove the flag reporter.html Team OPS · 1 point · filed by the stale-flag report Backlog',
      ]),
    )
  },
}

export const template = <template><OperateStage /></template>
