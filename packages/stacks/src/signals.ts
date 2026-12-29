import { MergeStateStatus, MergeableState, ReviewDecision, StatusState } from '@kiln/github'
import { ChecksSignal, RestackSignal, ReviewSignal, StateSignal } from './enums.ts'
import type { PullRequest } from './model.ts'
import { PolishSignal } from './polish.ts'

/** The five signals of a row. Each member has the word next to its icon (NFR-7). */
export interface Signals {
  review: ReviewSignal
  checks: ChecksSignal
  restack: RestackSignal
  state: StateSignal
  /** The polish ladder (FR-14 of the ladders and insights PRD). The list reads it later. */
  polish: PolishSignal
}

/**
 * The signals of a row: the review, the checks, the restack need and the state (FR-5). The polish
 * signal is No rounds until the list reads the ladders (withPolish).
 */
export function signalsOf(pr: PullRequest): Signals {
  return {
    review: review(pr.reviewDecision),
    checks: pr.partial ? ChecksSignal.Unknown : checks(pr.checks),
    restack: restack(pr.behindBy),
    state: pr.isDraft
      ? StateSignal.Draft
      : pr.mergeable === MergeableState.Conflicting
        ? StateSignal.Conflict
        : StateSignal.Open,
    polish: PolishSignal.None,
  }
}

const review = (decision: ReviewDecision | null): ReviewSignal =>
  decision === null
    ? ReviewSignal.None
    : ReviewDecision.match(decision)
        .when([ReviewDecision.Approved], () => ReviewSignal.Approved)
        .when([ReviewDecision.ChangesRequested], () => ReviewSignal.Changes)
        .when([ReviewDecision.ReviewRequired], () => ReviewSignal.Required)
        .exhaustive()

const checks = (state: StatusState | null): ChecksSignal =>
  state === null
    ? ChecksSignal.None
    : StatusState.match(state)
        .when([StatusState.Success], () => ChecksSignal.Pass)
        .when([StatusState.Failure, StatusState.Error], () => ChecksSignal.Fail)
        .when([StatusState.Pending, StatusState.Expected], () => ChecksSignal.Running)
        .exhaustive()

const restack = (behindBy: number | null): RestackSignal =>
  behindBy === null ? RestackSignal.Unknown : behindBy > 0 ? RestackSignal.Needed : RestackSignal.Ok

/** GitHub says that it can merge: MergeStateStatus CLEAN, HAS_HOOKS or UNSTABLE. */
const CAN_MERGE = new Set<MergeStateStatus>([
  MergeStateStatus.Clean,
  MergeStateStatus.HasHooks,
  MergeStateStatus.Unstable,
])

/**
 * Green (the glossary): ready for review, the required reviews approve it, the checks pass, it
 * needs no restack, and GitHub says that it can merge. A rule of the branch, such as resolved
 * threads, makes the merge state BLOCKED.
 */
export function isGreen(pr: PullRequest): boolean {
  return (
    !pr.partial &&
    !pr.isDraft &&
    (pr.reviewDecision === ReviewDecision.Approved || pr.reviewDecision === null) &&
    (pr.checks === StatusState.Success || pr.checks === null) &&
    pr.behindBy === 0 &&
    pr.mergeable === MergeableState.Mergeable &&
    CAN_MERGE.has(pr.mergeStateStatus)
  )
}
