// The header of a card and the rail foot of a stack (board Main): the state word, the checks,
// the lines, and the base of the stack at its tip.
import { MergeableState, ReviewDecision, StatusState } from '@kiln/github'
import { CardState } from './enums.ts'
import type { Group, Member } from './groups.ts'
import type { PullRequest } from './model.ts'

/** The state word: the first that holds of Draft, Conflicts, Ready to merge, Re-review, To review. */
export function cardStateOf(member: Member): CardState {
  const { pr } = member
  if (pr.isDraft) return CardState.Draft
  if (pr.mergeable === MergeableState.Conflicting) return CardState.Conflicts
  if (member.green) return CardState.ReadyToMerge
  if (pr.reviewDecision === ReviewDecision.ChangesRequested) return CardState.ReReview
  if (pr.reviewDecision === ReviewDecision.ReviewRequired) return CardState.ToReview
  if (pr.reviewDecision === ReviewDecision.Approved) return CardState.Approved
  return CardState.Open
}

/** "12 checks", "1 failing" or "Checks run"; an empty text with no checks. */
export function checksText(pr: PullRequest): string {
  if (pr.checks === StatusState.Pending || pr.checks === StatusState.Expected) return 'Checks run'
  const counts = pr.checkCounts
  if (counts === null || counts.total === 0) return ''
  if (counts.failing > 0) return `${counts.failing} failing`
  return `${counts.total} ${counts.total === 1 ? 'check' : 'checks'}`
}

/** "+188 −4", with U+2212 for the minus, as the board shows it. Empty for a first row. */
export const linesText = (pr: PullRequest): string =>
  pr.partial ? '' : `+${pr.additions} −${pr.deletions}`

/** The foot of the rail: "main at 3e9f0c2 · the stack needs no restack". */
export interface RailFoot {
  base: string
  /** The first 7 characters of the tip of the base. */
  oid: string
  /** The restack need, or an empty text when Kiln does not know it. */
  note: string
}

const AND = new Intl.ListFormat('en', { type: 'conjunction' })

export function railFootOf(group: Group): RailFoot {
  const bottom = group.members.at(-1)
  const behind = group.members.map(member => member.pr.behindBy)
  const needs = group.members.filter(member => (member.pr.behindBy ?? 0) > 0)
  const numbers = needs.map(member => `#${member.pr.number}`)
  const note = needs.length
    ? `${AND.format(numbers)} ${needs.length === 1 ? 'needs' : 'need'} a restack`
    : behind.includes(null)
      ? ''
      : 'the stack needs no restack'
  return { base: group.base, oid: bottom?.pr.baseOid.slice(0, 7) ?? '', note }
}
