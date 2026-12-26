import { ReviewSignal, type Member } from '@kiln/stacks'

/**
 * The reviews to do in a stack, bottom first, as merge order needs them: the pull requests that
 * are not drafts and wait for a review, or for a re-review after a change request. The steps are
 * "re-review #142" and "review #144". The stack page and the stack rail show them (boards Main
 * and PullRequest).
 */
export function reviewSteps(members: readonly Member[]): string[] {
  return [...members]
    .reverse()
    .filter(
      m =>
        !m.pr.isDraft &&
        (m.signals.review === ReviewSignal.Required || m.signals.review === ReviewSignal.Changes),
    )
    .map(
      m => `${m.signals.review === ReviewSignal.Changes ? 're-review' : 'review'} #${m.pr.number}`,
    )
}
