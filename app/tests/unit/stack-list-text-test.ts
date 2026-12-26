import { module, test } from 'qunit'
import { listNode, stack12Nodes } from '@kiln/host'
import { fromListNodes, groupPullRequests } from '@kiln/stacks'
import { nextStepParts, nextStepText } from 'kiln/components/stack-list/text'
import { groupOfRow, treeRows } from 'kiln/components/stack-list/tree-rows'

/** The groups of the nodes, with the head branches in `behind` behind their base by 2 commits. */
function groupsOf(nodes: ReturnType<typeof stack12Nodes>, behind: string[]) {
  const behindBy = new Map(nodes.map(node => [node.id, behind.includes(node.headRefName) ? 2 : 0]))
  return groupPullRequests(fromListNodes(nodes, behindBy)).groups
}

module('Unit | the words of the Stacks list (board Stacks)', function () {
  test('the pull request over the one to merge restacks on the base of the stack', function (assert) {
    const [group] = groupsOf(stack12Nodes(), ['virtual/port-tests'])

    assert.strictEqual(
      nextStepText(group!),
      'Merge #224, then restack #226 on main. #229 waits for a fix to its checks.',
    )
  })

  test('a pull request higher in the stack restacks on its own base branch', function (assert) {
    const [group] = groupsOf(stack12Nodes(), ['virtual/port-tests', 'virtual/pinning'])

    assert.strictEqual(
      nextStepText(group!),
      'Merge #224, then restack #226 on main and #231 on virtual/measure. #229 waits for a fix to its checks.',
    )
  })

  test('the next step names the failed checks of a pull request that the stack page read', function (assert) {
    const [group] = groupsOf(stack12Nodes(), ['virtual/port-tests'])
    const pr229 = group!.members.find(member => member.pr.number === 229)!.pr

    assert.strictEqual(
      nextStepText(group!, new Map([[pr229.id, ['test (chrome)']]])),
      'Merge #224, then restack #226 on main. #229 waits for a fix to test (chrome).',
    )
    assert.deepEqual(
      nextStepParts(group!, new Map([[pr229.id, ['test (chrome)', 'lint']]]))
        .filter(part => part.kind !== 'text')
        .map(part => `${part.kind}:${part.text}`),
      ['pr:#224', 'pr:#226', 'pr:#229', 'check:test (chrome)', 'check:lint'],
    )
  })

  test('the repo row of the single pull requests has the group of each of them', function (assert) {
    const repository = { nameWithOwner: 'joegaudet/kiln' }
    const nodes = [
      listNode({ number: 40, headRefName: 'a', repository, stack: null, stackEntry: null }),
      listNode({ number: 41, headRefName: 'b', repository, stack: null, stackEntry: null }),
    ]
    const [row] = treeRows(groupPullRequests(fromListNodes(nodes, new Map())).groups)

    assert.strictEqual(row?.kind, 'repo')
    assert.deepEqual(
      groupOfRow(row!)?.members.map(member => member.pr.number),
      [40, 41],
    )
  })
})
