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

/** The feature cycles of the team `team` (a key of `kiln_team_members`). */
export async function cyclesAnswer(deps: CyclesDeps, team: string): Promise<CyclesAnswer> {
  const settings = await deps.db
    .selectFrom('tracker_teams')
    .select('workflow')
    .where('team', '=', team)
    .executeTakeFirst()
  const workflow = readWorkflow(parsed(settings?.workflow)) ?? DEFAULT_WORKFLOW
  const categoryOf = new Map(workflow.map(state => [state.id, state.category]))
  const rows = await deps.db
    .selectFrom('tracker_issues')
    .select(['issue', 'team', 'flag', 'estimate_min', 'estimate_median', 'estimate_max'])
    .where('team', '=', team)
    .where('flag', 'is not', null)
    .execute()
  const issues: FeatureIssue[] = rows.map(row => ({
    id: row.issue,
    team: row.team,
    flag: row.flag as string,
    estimate:
      row.estimate_min !== null && row.estimate_median !== null && row.estimate_max !== null
        ? { min: row.estimate_min, median: row.estimate_median, max: row.estimate_max }
        : null,
  }))
  const ids = issues.map(issue => issue.id)
  const changes: StateChange[] =
    ids.length === 0
      ? []
      : (
          await deps.db
            .selectFrom('tracker_state_changes')
            .select(['issue', 'to_state', 'at'])
            .where('team', '=', team)
            .where('issue', 'in', ids)
            .orderBy('at')
            .execute()
        ).flatMap(row => {
          const to = categoryOf.get(row.to_state)
          return to ? [{ issue: row.issue, to, at: row.at.getTime() }] : []
        })

  const histories = await flagHistories(deps)
  // A flag key with no history at a flag source is a feature with no flag: its first good
  // production deployment after the last merge is its Live time.
  const known = new Set(histories.map(history => history.key))
  const merges = new Map<string, number>()
  for (const flag of new Set(issues.map(issue => issue.flag).filter(key => !known.has(key)))) {
    const own = issues.filter(issue => issue.flag === flag).map(issue => issue.id)
    const done = own.map(id =>
      changes
        .filter(c => c.issue === id && c.to === StateCategory.Done)
        .reduce((last, c) => Math.max(last, c.at), -Infinity),
    )
    if (done.every(Number.isFinite)) merges.set(flag, Math.max(...done))
  }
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
