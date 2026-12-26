// The answer of GET /cycles of the Kiln server for the stories and the tests of the feature
// cycles (Kiln Tracker WI-32). It is the data set of the InsightsCycles design board: the team
// HAR, 31 Live features in 22 weeks, and driver.playwright in its rollout.

interface Options {
  /** The rollout of driver.playwright: at 25%, halted at 25%, or a team with 9 Live features. */
  scenario?: 'running' | 'halted' | 'few'
}

type Source = 'benchdog' | 'waffle' | 'deployments'

/** Where Kiln gets each past feature, as on the board. Benchdog is the default. */
const SOURCES: Record<string, Source> = {
  'flag:search.v2': 'waffle',
  'flag:signup.v2': 'waffle',
  'switch:new.nav': 'waffle',
  'runner.cache': 'deployments',
  'reporter.json': 'deployments',
}

const round = (n: number) => Math.round(n * 100) / 100

/** A Live feature of the board: the days of its stages, and true when its rollout halted. */
type CycleRow = [
  flag: string,
  likelyDays: number,
  build: number,
  wait: number,
  rollout: number,
  bake: number,
  halt?: boolean,
]

/** One Live feature: its stages in days, its steps and its halt, as the board draws them. */
function row([flag, likelyDays, build, wait, rollout, bake, halt = false]: CycleRow) {
  const source = SOURCES[flag] ?? 'benchdog'
  const noFlag = source === 'deployments'
  const [roll, baked] = noFlag ? [0, 0] : [rollout, bake]
  const start = build + wait
  const at = (halt ? [0, 0.15, 0.75, 0.9] : [0, 0.2, 0.55, 0.85]).map(k => round(start + roll * k))
  return {
    flag,
    source,
    likelyDays,
    halts: source === 'benchdog' ? (halt ? 1 : 0) : null,
    build,
    wait,
    rollout: roll,
    bake: baked,
    total: round(start + roll + baked),
    steps: noFlag ? [] : at,
    haltsAt: halt ? [round(start + roll * 0.3)] : [],
  }
}

const CYCLE_ROWS: CycleRow[] = [
  ['runner.split', 16, 8, 0.5, 1.4, 1],
  ['reporter.junit', 14, 7, 1, 2.1, 1],
  ['driver.chromium', 21, 11, 0.5, 4.6, 1, true],
  ['flag:search.v2', 12, 6, 1.5, 1.2, 1],
  ['driver.firefox', 19, 10, 1, 5.2, 1, true],
  ['flag:signup.v2', 15, 8, 1.5, 1.8, 1],
  ['reporter.tap', 11, 5.5, 1.5, 3.9, 1, true],
  ['config.loader', 17, 9, 2, 4.4, 1, true],
  ['switch:new.nav', 13, 7, 1.5, 1.6, 1],
  ['driver.webkit', 20, 12, 1.5, 5.8, 1, true],
  ['runner.cache', 9, 4.5, 1, 1.3, 1],
  ['reporter.json', 10, 5, 1, 1.5, 1],
]
const CYCLES = CYCLE_ROWS.map(row)

/** The past features most like driver.playwright: in its rollout, and after its halt. */
const LIKE_RUNNING = [
  'runner.split',
  'reporter.junit',
  'driver.chromium',
  'flag:search.v2',
  'driver.firefox',
  'flag:signup.v2',
  'reporter.tap',
  'config.loader',
  'switch:new.nav',
  'driver.webkit',
]

const LIKE_HALTED = [
  'driver.chromium',
  'driver.firefox',
  'runner.shard',
  'reporter.html',
  'fixtures.v1',
  'config.loader',
  'driver.webkit',
  'reporter.tap',
  'cli.init',
  'runner.pool',
]

const HALTED_ROWS: CycleRow[] = [
  ['runner.shard', 18, 10, 1, 5.1, 1, true],
  ['reporter.html', 13, 9, 1, 6.4, 1, true],
  ['fixtures.v1', 16, 8.5, 1, 4.8, 1, true],
  ['cli.init', 12, 6, 0.5, 3.6, 1, true],
  ['runner.pool', 22, 12.7, 2, 7.2, 1, true],
]
const HALTED_CYCLES = HALTED_ROWS.map(row)

/** The runs of 2,000 for each day 1 to 12 (12 means 12 or more), as on the board. */
const RUNS_RUNNING = [20, 90, 200, 340, 440, 350, 250, 170, 70, 40, 20, 10]
const RUNS_HALTED = [0, 5, 15, 40, 160, 220, 280, 300, 290, 250, 200, 240]

const range = (p10: number, p50: number, p90: number) => ({ p10, p50, p90 })

/** The team of the board: 31 Live features in 22 weeks, 12 with a halt. */
const teamOf = () => ({
  weeks: 22,
  features: 32,
  metrics: {
    live: 31,
    perWeek: 31 / 22,
    ship: range(3, 5, 8),
    haltRate: 12 / 31,
    rollouts: 31,
    halted: 12,
    restore: range(1.5, 2.4, 3.5),
  },
  coverage: { features: 31, withHalts: 26, silent: ['waffle', 'deployments'] },
  check: { count: 22, inside: 19, rate: 19 / 22 },
  cycles: CYCLES,
})

/** A team with 9 Live features in 4 weeks: too few for a prediction. */
const fewTeamOf = () => ({
  weeks: 4,
  features: 10,
  metrics: {
    live: 9,
    perWeek: 9 / 4,
    ship: range(3, 5, 8),
    haltRate: 3 / 9,
    rollouts: 9,
    halted: 3,
    restore: range(1.5, 2.4, 3.5),
  },
  coverage: { features: 9, withHalts: 7, silent: ['waffle', 'deployments'] },
  check: { count: 0, inside: 0, rate: 0 },
  cycles: CYCLES.slice(0, 9),
})

/** The answer for a team with fewer than 10 Live features. */
const notReady = () => ({
  ready: false,
  live: 9,
  need: 10,
  days: null,
  rollout: null,
  bake: null,
  neighbours: [],
  beyond: false,
  histogram: null,
  runs: 0,
})

/** The prediction of driver.playwright, in its rollout or after its halt. */
function predictionOf(halted: boolean) {
  const byFlag = new Map([...CYCLES, ...HALTED_CYCLES].map(r => [r.flag, r]))
  const like = halted ? LIKE_HALTED : LIKE_RUNNING
  return {
    ready: true,
    live: 31,
    need: 0,
    days: halted ? range(5, 8, 12) : range(3, 5, 8),
    rollout: halted ? range(3, 5, 9) : range(0.5, 2, 4),
    bake: range(1, 1, 1),
    neighbours: like.map(flag => byFlag.get(flag)),
    beyond: false,
    histogram: { width: 1, counts: halted ? RUNS_HALTED : RUNS_RUNNING },
    runs: 2000,
  }
}

/** The feature driver.playwright, one day after its merge. */
const currentOf = (halted: boolean, prediction: object) => ({
  flag: 'driver.playwright',
  source: 'benchdog',
  stage: 'rollout',
  elapsed: 1,
  exposure: 0.25,
  halted,
  killed: false,
  row: {
    flag: 'driver.playwright',
    source: 'benchdog',
    likelyDays: 18,
    halts: halted ? 1 : 0,
    build: 9,
    wait: 0.5,
    rollout: null,
    bake: null,
    total: null,
    steps: [9.5, 10],
    haltsAt: halted ? [10.5] : [],
  },
  signals: {
    likelyDays: 18,
    min: 13,
    max: 29,
    issues: 5,
    teams: 1,
    guards: 3,
    approval: false,
    halts: halted ? 1 : 0,
  },
  prediction,
})

/** The raw answer of GET /cycles, as the server sends it. */
export function cyclesAnswer(options: Options = {}): Record<string, unknown> {
  const halted = options.scenario === 'halted'
  const few = options.scenario === 'few'
  const { weeks, features, metrics, coverage, check, cycles } = few ? fewTeamOf() : teamOf()
  const current = currentOf(halted, few ? notReady() : predictionOf(halted))
  return { team: 'HAR', weeks, features, metrics, coverage, current, check, cycles }
}
