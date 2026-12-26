// The Checks tab (FR-11): the jobs of statusCheckRollup by workflow, and the end of the log of a
// failed job.
import {
  CheckAnnotationLevel,
  CheckConclusion,
  CheckStatus,
  StatusState,
  type AnnotationNode,
  type ContextNode,
  type PrNode,
  type Read,
} from '@kiln/github'
import { AnnotationLevel, JobState } from './enums.ts'

export interface Annotation {
  path: string
  line: number
  endLine: number
  level: AnnotationLevel
  title: string | null
  message: string
}

export interface CheckJob {
  /** The id of the check run, which is the id of its job, for the log. Null for a status. */
  id: number | null
  name: string
  state: JobState
  url: string | null
  description: string | null
  annotations: Annotation[]
}

export interface CheckGroup {
  workflow: string
  jobs: CheckJob[]
}

export interface Checks {
  groups: CheckGroup[]
  /** For example "1 failing, 17 passed". */
  summary: string
  failing: number
}

export const STATUSES = 'Commit statuses'
const ORDER: JobState[] = JobState.values

const fromConclusion = (conclusion: CheckConclusion): JobState =>
  CheckConclusion.match(conclusion)
    .when(
      [
        CheckConclusion.ActionRequired,
        CheckConclusion.Failure,
        CheckConclusion.StartupFailure,
        CheckConclusion.TimedOut,
      ],
      () => JobState.Failed,
    )
    .when([CheckConclusion.Cancelled, CheckConclusion.Stale], () => JobState.Cancelled)
    .when([CheckConclusion.Success], () => JobState.Passed)
    .when([CheckConclusion.Skipped], () => JobState.Skipped)
    .when([CheckConclusion.Neutral], () => JobState.Neutral)
    .exhaustive()

/** A state of a commit status. A state that GitHub adds later counts as failed, as ERROR does. */
const fromStatus = (state: StatusState | undefined): JobState =>
  state === undefined
    ? JobState.Failed
    : StatusState.match(state)
        .when([StatusState.Success], () => JobState.Passed)
        .when([StatusState.Pending, StatusState.Expected], () => JobState.Pending)
        .when([StatusState.Error, StatusState.Failure], () => JobState.Failed)
        .exhaustive()

/** A check run that runs is pending. A conclusion that GitHub adds later is neutral. */
function runState(status: string, conclusion: string | null): JobState {
  if (CheckStatus.valueFor(status) !== CheckStatus.Completed || conclusion === null)
    return JobState.Pending
  const known = CheckConclusion.valueFor(conclusion)
  return known === undefined ? JobState.Neutral : fromConclusion(known)
}

const levelOf = (level: AnnotationNode['annotationLevel']): AnnotationLevel => {
  const known = level === null ? undefined : CheckAnnotationLevel.valueFor(level)
  if (known === undefined) return AnnotationLevel.Notice
  return CheckAnnotationLevel.match(known)
    .when([CheckAnnotationLevel.Failure], () => AnnotationLevel.Failure)
    .when([CheckAnnotationLevel.Warning], () => AnnotationLevel.Warning)
    .when([CheckAnnotationLevel.Notice], () => AnnotationLevel.Notice)
    .exhaustive()
}

function job(node: Read<ContextNode>): { workflow: string; job: CheckJob } {
  if (node.__typename === 'StatusContext') {
    const state = fromStatus(StatusState.valueFor(node.state))
    return {
      workflow: STATUSES,
      job: {
        id: null,
        name: node.context,
        state,
        url: node.targetUrl,
        description: node.description,
        annotations: [],
      },
    }
  }
  const state = runState(node.status, node.conclusion)
  return {
    workflow: node.checkSuite?.workflowRun?.workflow.name ?? STATUSES,
    job: {
      id: node.databaseId,
      name: node.name,
      state,
      url: node.detailsUrl,
      description: null,
      annotations: (node.annotations?.nodes ?? []).map(annotation => ({
        path: annotation.path,
        line: annotation.location.start.line,
        endLine: annotation.location.end.line,
        level: levelOf(annotation.annotationLevel),
        title: annotation.title,
        message: annotation.message,
      })),
    },
  }
}

/**
 * The check runs and the statuses of the head that failed, with the time that each ended or was
 * set (board Main).
 */
export function failedRunsOf(node: Read<PrNode>): Array<{ name: string; at: string }> {
  return (node.statusCheckRollup?.contexts.nodes ?? []).flatMap(context => {
    if (job(context).job.state !== JobState.Failed) return []
    if (context.__typename === 'StatusContext')
      return [{ name: context.context, at: context.createdAt }]
    return context.completedAt === null ? [] : [{ name: context.name, at: context.completedAt }]
  })
}

const rank = (state: JobState) => ORDER.indexOf(state)

/** The jobs by workflow: the groups with a failed job first, and in a group the failed jobs first. */
export function checksOf(node: Read<PrNode>): Checks {
  const groups = new Map<string, CheckJob[]>()
  for (const context of node.statusCheckRollup?.contexts.nodes ?? []) {
    const { workflow, job: entry } = job(context)
    groups.set(workflow, [...(groups.get(workflow) ?? []), entry])
  }
  const list = [...groups].map(([workflow, jobs]) => ({
    workflow,
    jobs: jobs.sort((a, b) => rank(a.state) - rank(b.state) || a.name.localeCompare(b.name)),
  }))
  const failed = (group: CheckGroup) => group.jobs.some(entry => entry.state === JobState.Failed)
  list.sort(
    (a, b) =>
      Number(failed(b)) - Number(failed(a)) ||
      Number(a.workflow === STATUSES) - Number(b.workflow === STATUSES) ||
      a.workflow.localeCompare(b.workflow),
  )
  const all = list.flatMap(group => group.jobs)
  const summary = ORDER.map(
    state => [state, all.filter(entry => entry.state === state).length] as const,
  )
    .filter(([, count]) => count > 0)
    .map(([state, count]) => `${count} ${state.value}`)
    .join(', ')
  return {
    groups: list,
    summary: summary === '' ? 'No checks' : summary,
    failing: all.filter(entry => entry.state === JobState.Failed).length,
  }
}

/** The number of log lines that the Checks tab shows (FR-11). */
export const LOG_LINES = 200

const STAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z ?/
// The colour codes of a terminal: ESC [ ... m.
const COLOUR = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, 'g')

/** The last lines of a log of GitHub Actions, with no time stamp and no colour code. */
export function logTail(text: string, lines = LOG_LINES): string[] {
  const all = text.split(/\r?\n/)
  if (all.at(-1) === '') all.pop()
  return all.slice(-lines).map(line => line.replace(STAMP, '').replace(COLOUR, ''))
}
