// Rollouts move issues, and Benchdog files OPS issues (Kiln Tracker FR-19, FR-20, WI-18). The
// server reads the flag events of each flag source, and writes the moves as Benchdog.
import { Enum } from '@real-enums/core'
import { CycleEventKind, StateCategory, type CycleEvent, type EstimateInput } from '@kiln/tracker'
import { Priority } from './enums.ts'
import { uuid5 } from './import.ts'
import { moveByPullRequest, type MoveStep } from './pull-requests.ts'
import { DEFAULT_WORKFLOW } from './schema.ts'
import type { Author, TeamDoc } from './team-doc.ts'

/** A step of the release of a flag, and the category of the state where its issues go. */
export class ReleaseStep extends Enum implements MoveStep {
  readonly category: StateCategory
  readonly from: readonly StateCategory[]

  constructor(value: string, category: StateCategory, from: readonly StateCategory[]) {
    super(value)
    this.category = category
    this.from = from
  }

  /** The first rollout step over 0%: the merged issues go In release. */
  static Release = ReleaseStep.of('release', StateCategory.InRelease, [StateCategory.Done])
  /** The flag held at 100% for 24 hours with no halt: Live. */
  static Live = ReleaseStep.of('live', StateCategory.Live, [
    StateCategory.Done,
    StateCategory.InRelease,
  ])
}

/** The release step of a flag event, or null. A halt or a kill moves no issue (FR-20). */
export function releaseStepOf(event: CycleEvent): ReleaseStep | null {
  if (event.kind === CycleEventKind.Completed) return ReleaseStep.Live
  if (event.kind === CycleEventKind.Step && (event.exposure ?? 0) > 0) return ReleaseStep.Release
  return null
}

/**
 * Moves each issue of the flag `flag` forward to the category of `step`, at the time of the flag
 * event. Gives the IDs that moved. An issue that has not merged, or that is there or further
 * already, stays.
 */
export function moveFlagIssues(
  doc: TeamDoc,
  flag: string,
  step: ReleaseStep,
  author: Author,
): string[] {
  return doc
    .issues()
    .issues.filter(issue => issue.flag === flag)
    .filter(issue => {
      // An issue that merged after the flag event moves at its merge, never before it.
      const last = Math.max(author.at, ...doc.history(issue.id).map(change => change.at))
      return moveByPullRequest(doc, issue.id, step, { ...author, at: last }) !== null
    })
    .map(issue => issue.id)
}

/** The kinds of the issues that Benchdog files in the team OPS. The value is the label. */
export class OpsKind extends Enum {
  readonly priority: Priority
  /** The first state of the issue. */
  readonly state: string
  readonly estimate: EstimateInput | null

  constructor(value: string, priority: Priority, state: string, estimate: EstimateInput | null) {
    super(value)
    this.priority = priority
    this.state = state
    this.estimate = estimate
  }

  /** A guard halted a rollout: the issue waits in Triage for an estimate. */
  static Halted = OpsKind.of('rollout-halted', Priority.Urgent, 'triage', null)
  /** A flag gave each actor the same value for 30 days: remove it, 1 point. */
  static Stale = OpsKind.of('stale-flag', Priority.Low, 'backlog', { min: 1, median: 1, max: 1 })
}

export interface OpsIssue {
  kind: OpsKind
  flag: string
  title: string
  /** The name of the UUID version 5 of the issue, so one event files one issue. */
  dedupe: string
}

/** The name of the team in an OPS room that has no team yet. */
export const OPS_TEAM_NAME = 'Operations'

/**
 * Files an issue in the team document of OPS. While an issue of the same kind and flag is open,
 * Kiln files no second issue and gives that issue (FR-19). The same event gives the same ID, so
 * a second delivery files nothing.
 */
export async function fileOpsIssue(
  doc: TeamDoc,
  input: OpsIssue,
  author: Author,
): Promise<{ id: string; filed: boolean }> {
  if (doc.team().name === '') doc.createTeam({ name: OPS_TEAM_NAME }, author)
  const workflow = doc.team().workflow.length > 0 ? doc.team().workflow : DEFAULT_WORKFLOW
  const finished = (state: string) => workflow.find(s => s.id === state)?.category.finished ?? false
  const open = doc
    .issues()
    .issues.find(
      issue =>
        issue.flag === input.flag &&
        issue.labels.includes(input.kind.value) &&
        !finished(issue.state),
    )
  if (open) return { id: open.id, filed: false }
  const id = await uuid5(input.dedupe)
  if (doc.issue(id)) return { id, filed: false }
  doc.createIssue(
    {
      id,
      title: input.title,
      state: input.kind.state,
      priority: input.kind.priority,
      ...(input.kind.estimate ? { estimate: input.kind.estimate } : {}),
    },
    author,
  )
  doc.set(id, 'flag', input.flag, author)
  doc.set(id, 'labels', [input.kind.value], author)
  return { id, filed: true }
}
