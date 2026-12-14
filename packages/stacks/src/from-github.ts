import {
  CheckConclusion,
  MergeStateStatus,
  MergeableState,
  ReviewDecision,
  StatusState,
  type CheckCounts,
  type ListNode,
  type Read,
} from '@kiln/github'
import type { PullRequest } from './model.ts'

/**
 * The open pull requests of a page of the list query, as the model of the list. `behindBy`
 * comes from the restack query, by node id. A search result that is not a pull request is an
 * empty object, and is left out.
 */
export function fromListNodes(
  nodes: readonly (Read<ListNode> | Read<Record<string, never>>)[],
  behindBy: Map<string, number | null>,
): PullRequest[] {
  return nodes
    .filter(isOpenPullRequest)
    .map(node => toPullRequest(node, behindBy.get(node.id) ?? null))
}

/** One node of GitHub as the model of the list, open or not. The PR frame uses it too (FR-9). */
export function toPullRequest(node: Read<ListNode>, behindBy: number | null): PullRequest {
  const pr: PullRequest = {
    id: node.id,
    repo: node.repository.nameWithOwner,
    number: node.number,
    title: node.title,
    body: node.body,
    url: node.url,
    author: node.author?.login ?? null,
    isDraft: node.isDraft,
    base: node.baseRefName,
    head: node.headRefName,
    headOid: node.headRefOid,
    isCrossRepository: node.isCrossRepository,
    reviewDecision:
      node.reviewDecision === null ? null : (ReviewDecision.valueFor(node.reviewDecision) ?? null),
    viewerApproved: node.viewerLatestReview?.state === 'APPROVED',
    checks:
      node.statusCheckRollup === null
        ? null
        : (StatusState.valueFor(node.statusCheckRollup.state) ?? null),
    checkCounts: node.statusCheckRollup === null ? null : countsOf(node.statusCheckRollup.contexts),
    additions: node.additions,
    deletions: node.deletions,
    updatedAt: node.updatedAt,
    baseOid: node.baseRefOid,
    mergeable: MergeableState.valueFor(node.mergeable) ?? MergeableState.Unknown,
    mergeStateStatus: MergeStateStatus.valueFor(node.mergeStateStatus) ?? MergeStateStatus.Unknown,
    behindBy,
  }
  if (node.stack === null || node.stackEntry === null) pr.stack = null
  else if (node.stack !== undefined && node.stackEntry !== undefined)
    pr.stack = {
      number: node.stack.number,
      size: node.stack.size,
      position: node.stackEntry.position,
      base: node.stack.baseRefName,
    }
  return pr
}

/** The states of a failed run: the set of the PR frame (packages/pr/src/checks.ts). */
const FAILED_RUN = new Set<CheckConclusion>([
  CheckConclusion.ActionRequired,
  CheckConclusion.Failure,
  CheckConclusion.StartupFailure,
  CheckConclusion.TimedOut,
])
const FAILED_STATUS = new Set<StatusState>([StatusState.Failure, StatusState.Error])

/**
 * The count of the checks and of the failed ones. CheckRunState has the values of
 * CheckConclusionState and of CheckStatusState, so a failed run reads as a CheckConclusion:
 * https://docs.github.com/graphql/reference/enums#checkrunstate
 */
function countsOf(counts: Read<CheckCounts>): { total: number; failing: number } {
  const failed = (
    byState: Read<CheckCounts>['checkRunCountsByState'],
    test: (s: string) => boolean,
  ) =>
    (byState ?? []).filter(entry => test(entry.state)).reduce((sum, entry) => sum + entry.count, 0)
  // A value that Kiln does not know is not a failure.
  const run = (state: string) => [...FAILED_RUN].some(failed => failed.value === state)
  const status = (state: string) => [...FAILED_STATUS].some(failed => failed.value === state)
  return {
    total: counts.checkRunCount + counts.statusContextCount,
    failing:
      failed(counts.checkRunCountsByState, run) + failed(counts.statusContextCountsByState, status),
  }
}

function isOpenPullRequest(
  node: Read<ListNode> | Read<Record<string, never>>,
): node is Read<ListNode> {
  return 'id' in node && node.state === 'OPEN'
}
