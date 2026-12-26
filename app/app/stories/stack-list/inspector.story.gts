import type { PlayContext } from '@jig-ts/harnessed'
import { StackInspectorHarness, StackListHarness, TreeHarness } from '@kiln/test-support'
import { withList } from 'kiln/stories/seed'
import ListStage from './list-stage.gts'
import { View } from 'kiln/enums'

/**
 * The Stacks page: the Tree has a row for each group and each pull request, and the panel has the
 * drawing of the selected stack, its next step with the Merge button, and its plan.
 */
export const story = {
  name: 'Kiln/StackList/Inspector',
  setup: withList(),
  play: async ({ env, step }: PlayContext) => {
    const inspector = new StackInspectorHarness(env)
    await step('The toolbar has the view switch of Stacks', () =>
      new StackListHarness(env).hasViewSwitch.should.equal(true),
    )
    await step('The pull request to merge is selected', () =>
      new TreeHarness(env).selectedRow.should.match(/^Add the virtual package #224/),
    )
    await step('The panel names the stack, draws it, and has the Merge button', async () => {
      await inspector.title.should.equal('Lattice plan')
      await inspector.drawing.should.eql([
        '#231 Draft',
        '#229 Checks fail',
        '#226 Restack next',
        '#224 Ready to merge',
      ])
      await inspector.mergeLabel.should.equal('Merge #224')
    })
  },
}

export const template = <template><ListStage @view={{View.Tree}} /></template>
