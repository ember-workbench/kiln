// The work of an agent (Kiln Tracker FR-28, WI-25). The MCP tools of the server use these reads
// and the take. `checkChange` refuses each other write of an agent (`DocProblem.AgentOnly`).
import { Enum } from '@real-enums/core'
import { StateCategory } from '@kiln/tracker'
import { RelationKind } from './enums.ts'
import { DEFAULT_WORKFLOW } from './schema.ts'
import type { Author, Issue, TeamDoc } from './team-doc.ts'

/** Why the server does not give an issue to an agent, with the words that the agent gets. */
export class TakeProblem extends Enum {
  readonly word: string

  constructor(value: string, word: string) {
    super(value)
    this.word = word
  }

  static NotReady = TakeProblem.of(
    'not-ready',
    'This issue is not ready: it needs the state Todo, three estimates and no open blocker.',
  )
  static Taken = TakeProblem.of('taken', 'Another person or agent has this issue.')
}

/** The states after which a blocker blocks no more. */
const CLOSED: readonly StateCategory[] = [
  StateCategory.Done,
  StateCategory.InRelease,
  StateCategory.Live,
  StateCategory.Canceled,
]

const categoryIn = (doc: TeamDoc) => {
  const workflow = doc.team().workflow
  return (state: string) => workflow.find(s => s.id === state)?.category
}

/** The open issues that block the issue `id`. */
function openBlockers(doc: TeamDoc, id: string): Issue[] {
  const categoryOf = categoryIn(doc)
  return doc
    .relations(id)
    .filter(r => r.kind === RelationKind.Blocks && r.to === id)
    .flatMap(r => {
      const blocker = doc.issue(r.from)
      const category = blocker && categoryOf(blocker.state)
      return blocker && !(category && CLOSED.includes(category)) ? [blocker] : []
    })
}

const fullEstimate = ({ estimate }: Issue) =>
  estimate.min != null && estimate.median != null && estimate.max != null

/** True when an agent can start the issue: in Todo, three estimates and no open blocker. */
function isReady(doc: TeamDoc, issue: Issue): boolean {
  return (
    categoryIn(doc)(issue.state) === StateCategory.Todo &&
    fullEstimate(issue) &&
    openBlockers(doc, issue.id).length === 0
  )
}

/** The ready issues that nobody has, by rank (FR-28, `kiln_ready_issues`). */
export function readyIssues(doc: TeamDoc): Issue[] {
  return doc.issues().issues.filter(issue => issue.assignee === null && isReady(doc, issue))
}

/** The issue with this key, or with this old key (an alias), or null. */
export function findIssueByKey(doc: TeamDoc, key: string): Issue | null {
  const { issues } = doc.issues()
  const byKey = issues.find(issue => issue.key === key)
  if (byKey) return byKey
  const aliased = [...doc.aliases()].find(([, aliases]) => aliases.includes(key))?.[0]
  return aliased ? doc.issue(aliased) : null
}

/** An issue as an agent reads it: plain JSON, with keys in the place of IDs. */
export interface AgentIssue {
  key: string
  title: string
  /** The name of the state, for example In progress. */
  state: string
  priority: string
  estimate: { min: number | null; median: number | null; max: number | null }
  assignee: string | null
  labels: string[]
  project: string | null
  cycle: string | null
  /** The keys of the open issues that block this issue. */
  blockedBy: string[]
  ready: boolean
}

export function agentIssue(doc: TeamDoc, issue: Issue): AgentIssue {
  const state = doc.team().workflow.find(s => s.id === issue.state)
  return {
    key: doc.displayKey(issue.id),
    title: issue.title,
    state: state?.name ?? issue.state,
    priority: issue.priority.value,
    estimate: {
      min: issue.estimate.min ?? null,
      median: issue.estimate.median ?? null,
      max: issue.estimate.max ?? null,
    },
    assignee: issue.assignee,
    labels: [...issue.labels],
    project: issue.project,
    cycle: issue.cycle,
    blockedBy: openBlockers(doc, issue.id).map(blocker => doc.displayKey(blocker.id)),
    ready: isReady(doc, issue),
  }
}

/**
 * Gives a ready issue to an agent (`kiln_take_issue`): the agent becomes the assignee, then the
 * issue moves to the first started state, both as the agent. Run it in the lock of the team, so
 * two agents do not take one issue. A second take by the same agent writes nothing.
 */
export function takeIssue(doc: TeamDoc, id: string, author: Author): TakeProblem | null {
  const issue = doc.issue(id)
  if (!issue) return TakeProblem.NotReady
  const started = categoryIn(doc)(issue.state) === StateCategory.Started
  if (issue.assignee === author.actor.id && started) return null
  if (issue.assignee !== null && issue.assignee !== author.actor.id) return TakeProblem.Taken
  if (!isReady(doc, issue)) return TakeProblem.NotReady
  const workflow = doc.team().workflow
  const to = workflow.find(s => s.category === StateCategory.Started) ?? DEFAULT_WORKFLOW[3]!
  if (issue.assignee === null) doc.set(id, 'assignee', author.actor.id, author)
  doc.move(id, to.id, author)
  return null
}
