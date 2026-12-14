import type { PlayContext } from '@jig-ts/harnessed'
import { StackInspectorHarness, StackListHarness, TreeHarness } from '@kiln/test-support'
import { withList } from 'kiln/stories/seed'
import ListStage from './list-stage.gts'
import { View } from 'kiln/enums'

/**
 * Board Stacks: the Tree is the grouped table, and the inspector has the summary of the selected
 * stack (Stack #12): the three numbers, the next step and the plan.
 */
export const story = {
  name: 'Kiln/StackList/Inspector',
  setup: withList(),
  play: async ({ env, step }: PlayContext) => {
    const inspector = new StackInspectorHarness(env)
    await step('The toolbar has the view switch of Stacks', () =>
      new StackListHarness(env).hasViewSwitch.should.equal(true),
    )
    await step('The first stack is selected', () =>
      new TreeHarness(env).selectedRow.should.match(/^Stack #12 /),
    )
    await step('The inspector names the stack and counts its pull requests', async () => {
      await inspector.title.should.equal('Stack #12')
      await inspector.numbers.should.eql(['1 ready', '1 failing', '1 to restack'])
    })
  },
}

export const template = <template><ListStage @view={{View.Tree}} /></template>
