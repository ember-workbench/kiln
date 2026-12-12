import { describe, expect, it } from 'vitest'
import { MergeStateStatus, MergeableState, ReviewDecision, StatusState } from '@kiln/github'
import {
  ChecksSignal,
  PolishSignal,
  RestackSignal,
  ReviewSignal,
  StateSignal,
  isGreen,
  signalsOf,
} from '@kiln/stacks'
import { pr } from './fixtures.ts'

describe('the signals of a row (FR-5, FR-14)', () => {
  it('give a word for the review, the checks, the restack need, the state and the polish', () => {
    expect(signalsOf(pr({ number: 1 }))).toEqual({
      review: ReviewSignal.Approved,
      checks: ChecksSignal.Pass,
      restack: RestackSignal.Ok,
      state: StateSignal.Open,
      polish: PolishSignal.None,
    })
  })

  it('say what blocks a pull request', () => {
    expect(
      signalsOf(
        pr({
          number: 1,
          isDraft: true,
          reviewDecision: ReviewDecision.ChangesRequested,
          checks: StatusState.Failure,
          behindBy: 3,
        }),
      ),
    ).toEqual({
      review: ReviewSignal.Changes,
      checks: ChecksSignal.Fail,
      restack: RestackSignal.Needed,
      state: StateSignal.Draft,
      polish: PolishSignal.None,
    })
  })

  it('show the other values', () => {
    const s = signalsOf(
      pr({
        number: 1,
        reviewDecision: ReviewDecision.ReviewRequired,
        checks: StatusState.Pending,
        behindBy: null,
        mergeable: MergeableState.Conflicting,
      }),
    )
    expect(s.review.word).toBe('Review required')
    expect(s.checks.word).toBe('Checks run')
    expect(s.restack.word).toBe('Restack unknown')
    expect(s.state.word).toBe('Conflicts')
    expect(signalsOf(pr({ number: 2, reviewDecision: null, checks: null })).review.word).toBe(
      'No review rule',
    )
    expect(signalsOf(pr({ number: 2, checks: null })).checks.word).toBe('No checks')
    expect(signalsOf(pr({ number: 2, checks: StatusState.Error })).checks.value).toBe('fail')
  })
})

describe('green (the glossary)', () => {
  it('is a ready, approved pull request with passing checks, no restack and a clean merge', () => {
    expect(isGreen(pr({ number: 1 }))).toBe(true)
    expect(isGreen(pr({ number: 1, reviewDecision: null }))).toBe(true)
    expect(isGreen(pr({ number: 1, mergeStateStatus: MergeStateStatus.HasHooks }))).toBe(true)
  })

  it.each([
    ['a draft', { isDraft: true }],
    ['a review required', { reviewDecision: ReviewDecision.ReviewRequired }],
    ['a failing check', { checks: StatusState.Failure }],
    ['a running check', { checks: StatusState.Pending }],
    ['a restack need', { behindBy: 1 }],
    ['an unknown restack need', { behindBy: null }],
    ['a conflict', { mergeable: MergeableState.Conflicting }],
    ['a blocked merge', { mergeStateStatus: MergeStateStatus.Blocked }],
  ])('is not %s', (_name, fields) => {
    expect(isGreen(pr({ number: 1, ...fields }))).toBe(false)
  })
})
