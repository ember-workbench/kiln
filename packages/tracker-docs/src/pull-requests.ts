// Pull requests move issues (Kiln Tracker FR-15, WI-15). The server finds the issue of a pull
// request by its key, then moves it with the author GitHub. A move only goes forward, so a
// second delivery of the same event writes nothing.
import { Enum } from '@real-enums/core'
import { StateCategory } from '@kiln/tracker'
import { DEFAULT_WORKFLOW, type WorkflowState } from './schema.ts'
import type { Author, TeamDoc } from './team-doc.ts'

/** What a pull request did, and the category of the state where its issue goes. */
export class PullRequestStep extends Enum {
  readonly category: StateCategory
  /** The categories from which the step moves an issue. */
  readonly from: readonly StateCategory[]

  constructor(value: string, category: StateCategory, from: readonly StateCategory[]) {
    super(value)
    this.category = category
    this.from = from
  }

  /** The pull request opened, opened again or is ready for review: In review. */
  static Open = PullRequestStep.of('open', StateCategory.Review, [
    StateCategory.Triage,
    StateCategory.Backlog,
    StateCategory.Todo,
    StateCategory.Started,
  ])
  /** The pull request merged into the trunk, alone or in a collapse: Done. */
  static Merge = PullRequestStep.of('merge', StateCategory.Done, [
    StateCategory.Triage,
    StateCategory.Backlog,
    StateCategory.Todo,
    StateCategory.Started,
    StateCategory.Review,
    StateCategory.Canceled,
  ])
}

/** A move that only goes forward: the target category and the categories that it moves from. */
export interface MoveStep {
  readonly category: StateCategory
  readonly from: readonly StateCategory[]
}

/**
 * Moves the issue `id` to the first state of the category of `step`, and gives that state. Gives
 * null when the issue is not in the document, the workflow has no such state, or the issue is
 * there or further already. Throws `DocRefused` as `TeamDoc.move` does, for example for an
 * issue in Triage with no full estimate.
 */
export function moveByPullRequest(
  doc: TeamDoc,
  id: string,
  step: MoveStep,
  author: Author,
): WorkflowState | null {
  const issue = doc.issue(id)
  if (!issue) return null
  const { workflow } = doc.team()
  const states = workflow.length > 0 ? workflow : DEFAULT_WORKFLOW
  const target = states.find(state => state.category === step.category)
  // A state that the workflow lost counts as Triage, as in the check of a move.
  const now = states.find(state => state.id === issue.state)?.category ?? StateCategory.Triage
  if (!target || !step.from.includes(now)) return null
  doc.move(id, target.id, author)
  return target
}
