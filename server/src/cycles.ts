// GET /cycles (Kiln Tracker WI-32, FR-32 to FR-36): the feature cycles of one team. The server
// reads the flag history of each configured source of @kiln/flags and the projection of the
// team, then `cyclesOf` gives the answer. The answer has flag keys, days and counts: no token
// and no URL of a source.
import {
  cyclesOf,
  deploymentSource,
  type CyclesAnswer,
  type Deployment,
  type FeatureIssue,
} from '@kiln/flags'
import type { KilnDatabase } from '@kiln/db'
import { StateCategory, type StateChange } from '@kiln/tracker'
import { DEFAULT_WORKFLOW, readWorkflow } from '@kiln/tracker-docs'
import { flagHistories } from './flag-issues.ts'
import { parsed, type OperateDeps } from './operate.ts'

export interface CyclesDeps extends Pick<OperateDeps, 'db' | 'flagEnv' | 'fetch' | 'now'> {
  /**
   * The deployments of the repos of the team, for the features with no flag. Without it, such
   * a feature never goes Live.
   */
  deployments?: () => Promise<Deployment[]>
}

/** The state category of each state of the workflow of the team. */
async function categoriesOf(db: KilnDatabase, team: string): Promise<Map<string, StateCategory>> {
  const settings = await db
    .selectFrom('tracker_teams')
    .select('workflow')
    .where('team', '=', team)
    .executeTakeFirst()
  const workflow = readWorkflow(parsed(settings?.workflow)) ?? DEFAULT_WORKFLOW
  return new Map(workflow.map(state => [state.id, state.category]))
}

interface EstimateRow {
  estimate_min: number | null
  estimate_median: number | null
  estimate_max: number | null
}

const estimateOf = ({
  estimate_min: min,
  estimate_median: median,
  estimate_max: max,
}: EstimateRow) => (min !== null && median !== null && max !== null ? { min, median, max } : null)

/** The issues of the team that carry the key of a flag. */
async function flagIssues(db: KilnDatabase, team: string): Promise<FeatureIssue[]> {
  const rows = await db
    .selectFrom('tracker_issues')
    .select(['issue', 'team', 'flag', 'estimate_min', 'estimate_median', 'estimate_max'])
    .where('team', '=', team)
    .where('flag', 'is not', null)
    .execute()
  return rows.map(row => ({
    id: row.issue,
    team: row.team,
    flag: row.flag as string,
    estimate: estimateOf(row),
  }))
}

/** The changes of state of the issues, the oldest first. */
async function changesOf(
  db: KilnDatabase,
  team: string,
  issues: readonly FeatureIssue[],
  categories: ReadonlyMap<string, StateCategory>,
): Promise<StateChange[]> {
  if (issues.length === 0) return []
  const rows = await db
    .selectFrom('tracker_state_changes')
    .select(['issue', 'to_state', 'at'])
    .where('team', '=', team)
    .where(
      'issue',
      'in',
      issues.map(issue => issue.id),
    )
    .orderBy('at')
    .execute()
  return rows.flatMap(row => {
    const to = categories.get(row.to_state)
    return to ? [{ issue: row.issue, to, at: row.at.getTime() }] : []
  })
}

/** The time of the last merge of each flag in `flags` whose issues all merged. */
function mergesOf(
  flags: ReadonlySet<string>,
  issues: readonly FeatureIssue[],
  changes: readonly StateChange[],
): Map<string, number> {
  const merges = new Map<string, number>()
  for (const flag of flags) {
    const own = issues.filter(issue => issue.flag === flag).map(issue => issue.id)
    const done = own.map(id =>
      changes
        .filter(c => c.issue === id && c.to === StateCategory.Done)
        .reduce((last, c) => Math.max(last, c.at), -Infinity),
    )
    if (done.every(Number.isFinite)) merges.set(flag, Math.max(...done))
  }
  return merges
}

/** The feature cycles of the team `team` (a key of `kiln_team_members`). */
export async function cyclesAnswer(deps: CyclesDeps, team: string): Promise<CyclesAnswer> {
  const categories = await categoriesOf(deps.db, team)
  const issues = await flagIssues(deps.db, team)
  const changes = await changesOf(deps.db, team, issues, categories)
  const histories = await flagHistories(deps)
  // A flag key with no history at a flag source is a feature with no flag: its first good
  // production deployment after the last merge is its Live time.
  const known = new Set(histories.map(history => history.key))
  const noFlag = new Set(issues.map(issue => issue.flag).filter(key => !known.has(key)))
  const merges = mergesOf(noFlag, issues, changes)
  if (deps.deployments && merges.size > 0) {
    const source = deploymentSource({
      deployments: deps.deployments,
      features: () => Promise.resolve([...merges].map(([key, mergedAt]) => ({ key, mergedAt }))),
      environment: deps.flagEnv.KILN_FLAGS_ENVIRONMENT,
    })
    histories.push(...(await source.histories()))
  }
  return cyclesOf({ team, histories, issues, changes, now: deps.now() })
}
