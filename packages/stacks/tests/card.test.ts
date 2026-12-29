import { describe, expect, it } from 'vitest'
import { MergeableState, ReviewDecision, StatusState } from '@kiln/github'
import {
  CardState,
  cardStateOf,
  checksText,
  groupPullRequests,
  linesText,
  railFootOf,
  type PullRequest,
} from '@kiln/stacks'
import { pr, stack12 } from './fixtures.ts'

const member = (fields: Partial<PullRequest>) =>
  groupPullRequests([pr({ number: 1, ...fields })]).groups[0]!.members[0]!

describe('the header of a card (board Main)', () => {
  it('gives the state word of the board, the first that holds', () => {
    expect(cardStateOf(member({ isDraft: true }))).toBe(CardState.Draft)
    expect(cardStateOf(member({ mergeable: MergeableState.Conflicting }))).toBe(CardState.Conflicts)
    expect(cardStateOf(member({}))).toBe(CardState.ReadyToMerge)
    expect(cardStateOf(member({ reviewDecision: ReviewDecision.ChangesRequested }))).toBe(
      CardState.ReReview,
    )
    expect(cardStateOf(member({ reviewDecision: ReviewDecision.ReviewRequired }))).toBe(
      CardState.ToReview,
    )
    // Approved, but a check fails: not ready to merge.
    expect(cardStateOf(member({ checks: StatusState.Failure }))).toBe(CardState.Approved)
    expect(cardStateOf(member({ reviewDecision: null, behindBy: 2 }))).toBe(CardState.Open)
    expect(CardState.ReadyToMerge.word).toBe('Ready to merge')
    expect(CardState.ReReview.word).toBe('Re-review')
    expect(CardState.ToReview.word).toBe('To review')
  })

  it('counts the checks, or the failing ones', () => {
    expect(checksText(pr({ number: 1, checkCounts: { total: 12, failing: 0 } }))).toBe('12 checks')
    expect(checksText(pr({ number: 1, checkCounts: { total: 1, failing: 0 } }))).toBe('1 check')
    expect(
      checksText(
        pr({ number: 1, checks: StatusState.Failure, checkCounts: { total: 12, failing: 1 } }),
      ),
    ).toBe('1 failing')
    expect(checksText(pr({ number: 1, checks: StatusState.Pending }))).toBe('Checks run')
    expect(checksText(pr({ number: 1, checks: null, checkCounts: null }))).toBe('')
  })

  it('gives the lines with a true minus sign', () => {
    expect(linesText(pr({ number: 1, additions: 188, deletions: 4 }))).toBe('+188 −4')
    // The first rows of a list have no lines and no checks yet.
    expect(linesText(pr({ number: 1, partial: true }))).toBe('')
  })
})

describe('the rail foot of a stack', () => {
  it('names the base at its tip, and the restack need', () => {
    const [group] = groupPullRequests(stack12()).groups
    expect(railFootOf(group!)).toEqual({
      base: 'main',
      oid: '3e9f0c2',
      note: 'the stack needs no restack',
    })
  })

  it('names the pull requests that need a restack', () => {
    const [group] = groupPullRequests(stack12({ 226: { behindBy: 2 } })).groups
    expect(railFootOf(group!).note).toBe('#226 needs a restack')
    const [two] = groupPullRequests(stack12({ 226: { behindBy: 2 }, 231: { behindBy: 1 } })).groups
    expect(railFootOf(two!).note).toBe('#231 and #226 need a restack')
  })

  it('says nothing of the restack when Kiln does not know it', () => {
    const [group] = groupPullRequests(stack12({ 229: { behindBy: null } })).groups
    expect(railFootOf(group!).note).toBe('')
  })
})
