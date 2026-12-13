import { describe, expect, it } from 'vitest'
import { MergeStateStatus, MergeableState, ReviewDecision, StatusState } from '@kiln/github'
import { listNode } from '@kiln/host'
import {
  ChecksSignal,
  Gap,
  GroupKind,
  IssueSource,
  RestackSignal,
  ReviewSignal,
  StateSignal,
  findIssue,
  groupPullRequests,
  prLinks,
  signalsOf,
  toPullRequest,
} from '@kiln/stacks'
import { pr, stack12 } from './fixtures.ts'

// The closed sets of the list are real enums (rebuild FR-7).
describe('the enums of the list (rebuild FR-7)', () => {
  it('reads the GitHub enums of a node of the list as their members', () => {
    const node = listNode({ number: 7, reviewDecision: 'CHANGES_REQUESTED' })

    const read = toPullRequest(node, 0)

    expect(read.reviewDecision).toBe(ReviewDecision.ChangesRequested)
    expect(read.mergeable).toBe(MergeableState.valueFor(node.mergeable))
    expect(read.mergeStateStatus).toBe(MergeStateStatus.valueFor(node.mergeStateStatus))
  })

  it('reads a merge state that GitHub adds later as UNKNOWN', () => {
    const node = listNode({ number: 7 })
    const later = { ...node, mergeStateStatus: 'QUEUED' } as unknown as typeof node

    expect(toPullRequest(later, 0).mergeStateStatus).toBe(MergeStateStatus.Unknown)
  })

  it('gives the four signals as members, each with its word', () => {
    const signals = signalsOf(
      pr({
        number: 1,
        reviewDecision: ReviewDecision.ChangesRequested,
        checks: StatusState.Pending,
        behindBy: 2,
        isDraft: true,
      }),
    )

    expect(signals.review).toBe(ReviewSignal.Changes)
    expect(signals.checks).toBe(ChecksSignal.Running)
    expect(signals.restack).toBe(RestackSignal.Needed)
    expect(signals.state).toBe(StateSignal.Draft)
    expect(
      [signals.review, signals.checks, signals.restack, signals.state].map(s => s.word),
    ).toEqual(['Changes requested', 'Checks run', 'Needs restack', 'Draft'])
  })

  it('gives the kind of a group as a member', () => {
    const { groups } = groupPullRequests([...stack12(), pr({ number: 40, stack: null })])

    expect(groups.map(group => group.kind)).toEqual([GroupKind.Stack, GroupKind.Single])
  })

  it('gives the source of an issue ID and the gap as members, each with its text', () => {
    const issue = findIssue(
      { repo: 'ember-workbench/ember-lattice', head: 'kiln-12-tree', title: 'A title', body: '' },
      new Set(['KILN']),
    )

    expect(issue?.source).toBe(IssueSource.Branch)
    expect(IssueSource.Branch.text).toBe('from the branch name')

    const links = prLinks(
      { repo: 'ember-workbench/ember-lattice', head: 'tree', title: 'A title', body: '' },
      { state: 'none' },
      new Set(),
    )
    expect(links?.gap).toBe(Gap.NoKnowledgeBase)
    expect(Gap.NoKnowledgeBase.label).toBe('No knowledge base')
  })
})
