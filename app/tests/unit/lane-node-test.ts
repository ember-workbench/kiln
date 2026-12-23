import { module, test } from 'qunit'
import { stack12Nodes } from '@kiln/host'
import { fromListNodes, groupPullRequests } from '@kiln/stacks'
import { LaneNode, laneNodeOf } from 'kiln/components/stack-list/lane'

/** The groups of stack #12, with #226 behind its base by 2 commits (board Stacks). */
function stack12() {
  const nodes = stack12Nodes()
  const behindBy = new Map(
    nodes.map(node => [node.id, node.headRefName === 'virtual/port-tests' ? 2 : 0]),
  )
  return groupPullRequests(fromListNodes(nodes, behindBy)).groups[0]!
}

module('Unit | the nodes of a Graph lane (TP-12, board Graph A)', function () {
  test('each node shows the next step of its pull request, top first', function (assert) {
    const kinds = stack12().members.map(member => [member.pr.number, laneNodeOf(member)])

    assert.deepEqual(kinds, [
      [231, LaneNode.Wait],
      [229, LaneNode.Fail],
      [226, LaneNode.Restack],
      [224, LaneNode.Ready],
    ])
  })

  test('the key names each node in the order of board Graph A', function (assert) {
    assert.deepEqual(
      (LaneNode.values as LaneNode[]).map(node => [node.value, node.word]),
      [
        ['ready', 'Ready to merge'],
        ['fail', 'Checks fail'],
        ['restack', 'Needs restack'],
        ['wait', 'Waits for a review or checks'],
      ],
    )
  })
})
