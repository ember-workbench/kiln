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

/** The signals of a node. A value that GitHub adds later reads as null, or as unknown. */
function signalFields(node: Read<ListNode>) {
  const { reviewDecision, statusCheckRollup: rollup } = node
  return {
    reviewDecision:
      reviewDecision === null ? null : (ReviewDecision.valueFor(reviewDecision) ?? null),
    viewerApproved: node.viewerLatestReview?.state === 'APPROVED',
    checks: rollup === null ? null : (StatusState.valueFor(rollup.state) ?? null),
    checkCounts: rollup === null ? null : countsOf(rollup.contexts),
    mergeable: MergeableState.valueFor(node.mergeable) ?? MergeableState.Unknown,
    mergeStateStatus: MergeStateStatus.valueFor(node.mergeStateStatus) ?? MergeStateStatus.Unknown,
  }
}

/** The stack field: null in no stack, and no field when GitHub sent no stack data. */
function stackField({ stack, stackEntry }: Read<ListNode>): Pick<PullRequest, 'stack'> {
  if (stack === null || stackEntry === null) return { stack: null }
  if (stack === undefined || stackEntry === undefined) return {}
  const { number, size, baseRefName: base } = stack
  return { stack: { number, size, position: stackEntry.position, base } }
}

/** One node of GitHub as the model of the list, open or not. The PR frame uses it too (FR-9). */
export function toPullRequest(node: Read<ListNode>, behindBy: number | null): PullRequest {
  return {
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
    ...signalFields(node),
    additions: node.additions,
    deletions: node.deletions,
    updatedAt: node.updatedAt,
    baseOid: node.baseRefOid,
    behindBy,
    ...stackField(node),
  }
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
