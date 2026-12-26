import { describe, expect, it } from 'vitest'
import { MergeStateStatus, StatusState } from '@kiln/github'
import { GroupKind, NO_STACK_DATA, groupPullRequests } from '@kiln/stacks'
import { pr, stack12 } from './fixtures.ts'

const numbers = (group: { members: { pr: { number: number } }[] }) =>
  group.members.map(m => m.pr.number)

describe('a GitHub stack (FR-5)', () => {
  it('is one group, top first, with the label of the stack', () => {
    const { groups, notice } = groupPullRequests(stack12())
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({
      kind: GroupKind.Stack,
      label: 'Stack #12',
      base: 'main',
      size: 4,
    })
    expect(numbers(groups[0]!)).toEqual([231, 229, 226, 224])
    expect(notice).toBeNull()
  })

  it('puts the pull requests at their positions when the list sends them in another order', () => {
    const { groups } = groupPullRequests(stack12().reverse())
    expect(numbers(groups[0]!)).toEqual([231, 229, 226, 224])
  })

  it('puts the merge line on the highest pull request that can merge with each one below', () => {
    const { groups } = groupPullRequests(stack12({ 226: { behindBy: 2 } }))
    expect(groups[0]!.mergeLine).toBe(224)
  })

  it('has the merge line at the top when each pull request is green', () => {
    expect(groupPullRequests(stack12()).groups[0]!.mergeLine).toBe(231)
  })

  it('has no merge line when the bottom pull request cannot merge', () => {
    const { groups } = groupPullRequests(
      stack12({ 224: { checks: StatusState.Failure, mergeStateStatus: MergeStateStatus.Blocked } }),
    )
    expect(groups[0]!.mergeLine).toBeNull()
  })

  it('keeps two stacks of two repos apart, in the order of the list', () => {
    const other = stack12().map(p => ({ ...p, repo: 'joegaudet/harnessed', id: `${p.id}-h` }))
    const { groups } = groupPullRequests([...stack12(), ...other])
    expect(groups.map(g => g.repo)).toEqual(['joegaudet/ember-lattice', 'joegaudet/harnessed'])
  })
})

describe('the pull requests with no GitHub stack (FR-5)', () => {
  it('make a branch chain when each one is based on the head of another', () => {
    const { groups } = groupPullRequests([
      pr({ number: 10, base: 'main', head: 'a' }),
      pr({ number: 12, base: 'b', head: 'c' }),
      pr({ number: 11, base: 'a', head: 'b' }),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ kind: GroupKind.Chain, label: 'Branch chain', base: 'main' })
    expect(numbers(groups[0]!)).toEqual([12, 11, 10])
  })

  it('make a tree when two are based on the head of the same one', () => {
    const { groups } = groupPullRequests([
      pr({ number: 10, base: 'main', head: 'a' }),
      pr({ number: 11, base: 'a', head: 'b' }),
      pr({ number: 12, base: 'a', head: 'c' }),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]!.kind).toBe(GroupKind.Tree)
    const root = groups[0]!.members.find(m => m.pr.number === 10)!
    expect(root.depth).toBe(0)
    expect(
      groups[0]!.members
        .filter(m => m.parent === root.pr.id)
        .map(m => m.pr.number)
        .sort(),
    ).toEqual([11, 12])
    expect(groups[0]!.mergeLine).toBeNull()
  })

  it('are single when no other pull request is on their branches', () => {
    const { groups } = groupPullRequests([pr({ number: 7 }), pr({ number: 8 })])
    expect(groups.map(g => [g.kind, g.label])).toEqual([
      [GroupKind.Single, '#7'],
      [GroupKind.Single, '#8'],
    ])
  })

  it('stay in the list when they are on the branches of each other', () => {
    const { groups } = groupPullRequests([
      pr({ number: 10, base: 'main', head: 'dev' }),
      pr({ number: 11, base: 'dev', head: 'main' }),
      pr({ number: 12, base: 'dev', head: 'fix' }),
    ])

    expect(groups.map(g => [g.kind, numbers(g)])).toEqual([
      [GroupKind.Chain, [12, 10]],
      [GroupKind.Single, [11]],
    ])
  })

  it('do not chain a pull request of a fork to a branch of the same name', () => {
    const { groups } = groupPullRequests([
      pr({ number: 10, base: 'main', head: 'a' }),
      pr({ number: 11, base: 'a', head: 'b', isCrossRepository: true }),
    ])
    expect(groups.map(g => g.kind)).toEqual([GroupKind.Single, GroupKind.Single])
  })

  it('do not chain across repos', () => {
    const { groups } = groupPullRequests([
      pr({ number: 10, base: 'main', head: 'a' }),
      pr({ number: 11, base: 'a', head: 'b', repo: 'joegaudet/harnessed' }),
    ])
    expect(groups.map(g => g.kind)).toEqual([GroupKind.Single, GroupKind.Single])
  })
})

describe('an answer with no stack fields (FR-5)', () => {
  it('makes branch chains from the base and head branches, with the notice', () => {
    const prs = stack12().map(p => {
      const { stack: _stack, ...rest } = p
      return rest
    })
    const { groups, notice } = groupPullRequests(prs)
    expect(notice).toBe(NO_STACK_DATA)
    expect(NO_STACK_DATA).toBe('GitHub sent no stack data. The groups come from the branches.')
    expect(groups).toHaveLength(1)
    expect(groups[0]!.kind).toBe(GroupKind.Chain)
    expect(numbers(groups[0]!)).toEqual([231, 229, 226, 224])
  })
})
