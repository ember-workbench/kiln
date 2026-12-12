// The source with no flag provider: the first good production deployment after the merge of a
// feature is its Live time. Rollout and bake are 0, and there are no halts.
// The deployments come from GitHub: GET /repos/{owner}/{repo}/deployments and the statuses of
// each one (https://docs.github.com/en/rest/deployments/deployments).
import { CycleEventKind } from '@kiln/tracker'
import { FlagSourceKind, type FlagHistory, type FlagSource } from './source.ts'

export interface Deployment {
  sha: string
  environment: string
  /** The state of the last status: `success`, `failure`, `error`, `in_progress` and more. */
  state: string
  /** The time of the last status, in milliseconds. */
  at: number
}

export interface MergedFeature {
  key: string
  mergedAt: number
}

export interface DeploymentSourceOptions {
  deployments: () => Promise<Deployment[]>
  /** The features whose last pull request merged. */
  features: () => Promise<MergedFeature[]>
  /** The environment that users see. */
  environment?: string
}

export function deploymentSource(options: DeploymentSourceOptions): FlagSource {
  const environment = options.environment ?? 'production'
  return {
    kind: FlagSourceKind.Deployments,
    async histories(): Promise<FlagHistory[]> {
      const good = (await options.deployments())
        .filter(d => d.environment === environment && d.state === 'success')
        .sort((a, b) => a.at - b.at)
      return (await options.features()).map(feature => {
        // shortcut: a deployment after the merge is taken to hold the merge. Compare the commits
        // when a team deploys branches other than the default branch.
        const live = good.find(d => d.at >= feature.mergedAt)
        return {
          key: feature.key,
          source: FlagSourceKind.Deployments,
          fromStart: true,
          events: live
            ? [
                { kind: CycleEventKind.Step, at: live.at, exposure: 1 },
                { kind: CycleEventKind.Completed, at: live.at },
              ]
            : [],
        }
      })
    },
  }
}
