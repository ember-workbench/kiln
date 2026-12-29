// The closed sets of the list, as real enums (rebuild plan FR-7). A signal has the word next to
// its icon: a row never shows a signal with an icon only (NFR-7).
import { Enum } from '@real-enums/core'

/** An enum whose members carry the word that the row shows. */
class Worded extends Enum {
  readonly word: string

  // No parameter property: the scripts load this file with the type stripping of Node.
  constructor(value: string, word: string) {
    super(value)
    this.word = word
  }
}

/** The review signal: what the review rules say. */
export class ReviewSignal extends Worded {
  static Approved = ReviewSignal.of('approved', 'Approved')
  static Changes = ReviewSignal.of('changes', 'Changes requested')
  static Required = ReviewSignal.of('required', 'Review required')
  static None = ReviewSignal.of('none', 'No review rule')
}

/** The checks signal: the state of the check rollup of the head. */
export class ChecksSignal extends Worded {
  static Pass = ChecksSignal.of('pass', 'Checks pass')
  static Fail = ChecksSignal.of('fail', 'Checks fail')
  static Running = ChecksSignal.of('running', 'Checks run')
  static None = ChecksSignal.of('none', 'No checks')
  static Unknown = ChecksSignal.of('unknown', 'Checks unknown')
}

/** The restack signal: whether the head is behind its base. */
export class RestackSignal extends Worded {
  static Ok = RestackSignal.of('ok', 'Up to date')
  static Needed = RestackSignal.of('needed', 'Needs restack')
  static Unknown = RestackSignal.of('unknown', 'Restack unknown')
}

/** The state signal: ready, a draft, or with conflicts. */
export class StateSignal extends Worded {
  static Open = StateSignal.of('open', 'Ready')
  static Draft = StateSignal.of('draft', 'Draft')
  static Conflict = StateSignal.of('conflict', 'Conflicts')
}

/** The state word in the header of a card (board Main): what the pull request waits for. */
export class CardState extends Worded {
  static Draft = CardState.of('draft', 'Draft')
  static Conflicts = CardState.of('conflicts', 'Conflicts')
  static ReadyToMerge = CardState.of('ready', 'Ready to merge')
  static ReReview = CardState.of('re-review', 'Re-review')
  static ToReview = CardState.of('to-review', 'To review')
  static Approved = CardState.of('approved', 'Approved')
  static Open = CardState.of('open', 'Open')
}

/** How the list found a group (FR-5): a GitHub stack, a chain or a tree of branches, or one PR. */
export class GroupKind extends Enum {
  static Stack = GroupKind.of('stack')
  static Chain = GroupKind.of('chain')
  static Tree = GroupKind.of('tree')
  static Single = GroupKind.of('single')
}

/** Where Kiln found the issue ID of a pull request (FR-7), by the rules of Linear. */
export class IssueSource extends Enum {
  static Branch = IssueSource.of('branch')
  static Title = IssueSource.of('title')
  static Description = IssueSource.of('description')

  /** The words that say where the ID is. The description also needs its quote (sourceText). */
  get text(): string {
    return `from the ${this === IssueSource.Branch ? 'branch name' : this.value}`
  }
}

/** The gap mark of a pull request (FR-7). */
export class Gap extends Enum {
  static NoIssue = Gap.of('no-issue')
  static NotInPlan = Gap.of('not-in-plan')
  static NoKnowledgeBase = Gap.of('no-knowledge-base')

  /** The text of the mark, for the chip and the dialog. */
  override get label(): string {
    return Gap.match(this)
      .when([Gap.NoIssue], () => 'No issue')
      .when([Gap.NotInPlan], () => 'Not in a plan')
      .when([Gap.NoKnowledgeBase], () => 'No knowledge base')
      .exhaustive()
  }
}
