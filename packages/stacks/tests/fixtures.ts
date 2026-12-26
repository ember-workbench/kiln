import { MergeStateStatus, MergeableState, ReviewDecision, StatusState } from '@kiln/github'
import type { PullRequest } from '@kiln/stacks'

let next = 1

/** A green pull request of joegaudet/ember-lattice, with the fields that a test changes. */
export function pr(fields: Partial<PullRequest> & { number: number }): PullRequest {
  return {
    id: `PR_${next++}`,
    repo: 'joegaudet/ember-lattice',
    title: `Change ${fields.number}`,
    body: '',
    url: `https://github.com/joegaudet/ember-lattice/pull/${fields.number}`,
    author: 'joegaudet',
    isDraft: false,
    base: 'main',
    head: `branch-${fields.number}`,
    headOid: `${fields.number}`.padStart(40, '0'),
    isCrossRepository: false,
    reviewDecision: ReviewDecision.Approved,
    viewerApproved: false,
    checks: StatusState.Success,
    checkCounts: { total: 4, failing: 0 },
    additions: 10,
    deletions: 2,
    updatedAt: '2026-12-04T10:00:00Z',
    baseOid: '3e9f0c2'.padEnd(40, '0'),
    mergeable: MergeableState.Mergeable,
    mergeStateStatus: MergeStateStatus.Clean,
    stack: null,
    behindBy: 0,
    ...fields,
  }
}

/** Stack #12 of FR-5: #224, #226, #229 and #231 at the positions 1 to 4. */
export function stack12(changes: Record<number, Partial<PullRequest>> = {}): PullRequest[] {
  const numbers = [224, 226, 229, 231]
  return numbers.map((number, i) =>
    pr({
      number,
      base: i === 0 ? 'main' : `branch-${numbers[i - 1]}`,
      stack: { number: 12, size: 4, position: i + 1, base: 'main' },
      ...changes[number],
    }),
  )
}
