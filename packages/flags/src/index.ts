// The flag sources of Kiln (Kiln Tracker PRD, flag sources): the cycle events of each feature from
// Benchdog, Waffle, other flag providers, or the deployments of GitHub when a team has no flags.
export {
  FlagSourceKind,
  FlagSourceLevel,
  haltCoverage,
  withBake,
  type BakeOptions,
  type FlagHistory,
  type FlagSource,
} from './source.ts'
export { SnapshotHistory, type Exposures, type SnapshotHistoryJSON } from './snapshots.ts'
export { snapshotSource, type PolledSource, type SnapshotSourceOptions } from './polled.ts'
export {
  deploymentSource,
  type Deployment,
  type DeploymentSourceOptions,
  type MergedFeature,
} from './deployments.ts'
export { benchdogSource, type BenchdogSourceOptions } from './benchdog.ts'
export {
  readWaffleTables,
  waffleExposures,
  waffleHttp,
  wafflePostgres,
  waffleSource,
  type WaffleFlagRow,
  type WaffleHttpOptions,
  type WafflePostgresOptions,
  type WaffleSampleRow,
  type WaffleSourceOptions,
  type WaffleSwitchRow,
  type WaffleTables,
} from './waffle.ts'
export {
  GrowthBookRuleType,
  growthbookExposures,
  growthbookSource,
  readGrowthBookPage,
  type GrowthBookEnvironment,
  type GrowthBookFeature,
  type GrowthBookRule,
  type GrowthBookSourceOptions,
  type GrowthBookVariation,
} from './growthbook.ts'
export {
  launchdarklyExposures,
  launchdarklySource,
  type LaunchDarklyOptions,
  type LaunchDarklySourceOptions,
} from './launchdarkly.ts'
export {
  statsigExposures,
  statsigSource,
  type StatsigCondition,
  type StatsigGate,
  type StatsigGatesPage,
  type StatsigRule,
  type StatsigSourceOptions,
} from './statsig.ts'
export {
  vercelEvents,
  vercelExposure,
  vercelFlagsSource,
  type VercelEnvironment,
  type VercelFlagData,
  type VercelFlagsSourceOptions,
} from './vercel-flags.ts'
export {
  unleashExposure,
  unleashSource,
  type UnleashSourceOptions,
  type UnleashStrategy,
} from './unleash.ts'
export { configuredSources, flagManifest, readFlagEnv, type FlagEnv } from './config.ts'
export {
  FlagControl,
  FlagStatus,
  OperateAnswerValue,
  ROLLOUT_STEPS,
  nextStep,
  readOperateAnswer,
  type OperateAnswer,
  type OperateAuditEntry,
  type OperateFiled,
  type OperateFlag,
  type OperateSource,
} from './operate.ts'
export {
  CyclesAnswerValue,
  readCyclesAnswer,
  type CurrentWire,
  type CycleRow,
  type CyclesAnswer,
  type DayRange,
  type PredictionWire,
  type RunHistogram,
} from './cycles.ts'
export { cyclesOf, type CyclesInput, type FeatureIssue } from './insights.ts'
