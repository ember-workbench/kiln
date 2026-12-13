import { listNode, stack12Nodes } from '@kiln/host'
import { storyHost, withList } from 'kiln/stories/seed'
import ListStage from './list-stage.gts'
import { View } from 'kiln/enums'

/**
 * FR-7: the three gap marks. #240 has a branch with a key of no links file (No issue), #241 names
 * an issue of no work item (Not in a plan), and ember-workbench/kiln has no links.json (No knowledge
 * base).
 */
export const story = {
  name: 'Kiln/StackList/Gap marks',
  setup: withList(() =>
    storyHost([
      ...stack12Nodes(),
      listNode({ number: 240, title: 'Cache the rows', headRefName: 'feat/ABC-12-cache' }),
      listNode({ number: 241, title: 'LAT-99 Sort the rows' }),
      listNode({
        number: 7,
        title: 'Add the links',
        repository: { nameWithOwner: 'ember-workbench/kiln' },
        body: 'Fixes LAT-42',
      }),
    ]),
  ),
}

export const template = <template><ListStage @view={{View.Cards}} /></template>
