// The pull request of the list, as the groups and the rows read it (the entity PULL_REQUEST
// of the plan). The app maps each node of the list query of @kiln/github to it.

import type { MergeStateStatus, MergeableState, ReviewDecision, StatusState } from '@kiln/github'

export interface PullRequest {
  /** The node id of GitHub. */
  id: string
  /** owner/name */
  repo: string
  number: number
  title: string
  /** The description, in Markdown. FR-7 reads the magic words in it. */
  body: string
  url: string
  author: string | null
  isDraft: boolean
  /** The base branch. */
  base: string
  /** The head branch. */
  head: string
  /** The head commit (headRefOid). Kiln reads the ladder of the branch at it (FR-13). */
  headOid: string
  isCrossRepository: boolean
  reviewDecision: ReviewDecision | null
  /** True when the last review of the account that reads the list approves it. */
  viewerApproved: boolean
  /** The state of statusCheckRollup, or null with no checks. */
  checks: StatusState | null
  /** The check runs and statuses of the head, and how many failed. Null with no checks. */
  checkCounts: { total: number; failing: number } | null
  /** The lines that the pull request adds and removes. */
  additions: number
  deletions: number
  /** The last change, as ISO 8601. */
  updatedAt: string
  /** The tip of the base branch (baseRefOid). */
  baseOid: string
  mergeable: MergeableState
  mergeStateStatus: MergeStateStatus
  /**
   * The GitHub stack: null when the pull request is in no stack. Undefined when GitHub sent no
   * stack fields; then the groups come from the branches (FR-5).
   */
  stack?: { number: number; size: number; position: number; base: string } | null
  /** The commits that the head is behind the base. Null when it is not known. */
  behindBy: number | null
  /**
   * True for a first row, before GitHub gave the lines, the merge state and the checks. Those
   * fields then hold no data: the row must not say "No checks" or "+0 −0".
   */
  partial?: boolean
}
