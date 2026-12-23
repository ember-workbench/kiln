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

/** One Live feature: its stages in days, its steps and its halt, as the board draws them. */
function row(
  flag: string,
  likelyDays: number,
  build: number,
  wait: number,
  rollout: number,
  bake: number,
  halt = false,
) {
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

const CYCLES = [
  row('runner.split', 16, 8, 0.5, 1.4, 1),
  row('reporter.junit', 14, 7, 1, 2.1, 1),
  row('driver.chromium', 21, 11, 0.5, 4.6, 1, true),
  row('flag:search.v2', 12, 6, 1.5, 1.2, 1),
  row('driver.firefox', 19, 10, 1, 5.2, 1, true),
  row('flag:signup.v2', 15, 8, 1.5, 1.8, 1),
  row('reporter.tap', 11, 5.5, 1.5, 3.9, 1, true),
  row('config.loader', 17, 9, 2, 4.4, 1, true),
  row('switch:new.nav', 13, 7, 1.5, 1.6, 1),
  row('driver.webkit', 20, 12, 1.5, 5.8, 1, true),
  row('runner.cache', 9, 4.5, 1, 1.3, 1),
  row('reporter.json', 10, 5, 1, 1.5, 1),
]

const RUNNING_LIKE = [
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

const HALTED_LIKE = [
  row('runner.shard', 18, 10, 1, 5.1, 1, true),
  row('reporter.html', 13, 9, 1, 6.4, 1, true),
  row('fixtures.v1', 16, 8.5, 1, 4.8, 1, true),
  row('cli.init', 12, 6, 0.5, 3.6, 1, true),
  row('runner.pool', 22, 12.7, 2, 7.2, 1, true),
]

/** The runs of 2,000 for each day 1 to 12 (12 means 12 or more), as on the board. */
const RUNS_RUNNING = [20, 90, 200, 340, 440, 350, 250, 170, 70, 40, 20, 10]
const RUNS_HALTED = [0, 5, 15, 40, 160, 220, 280, 300, 290, 250, 200, 240]

/** The raw answer of GET /cycles, as the server sends it. */
export function cyclesAnswer(options: Options = {}): Record<string, unknown> {
  const halted = options.scenario === 'halted'
  const few = options.scenario === 'few'
  const byFlag = new Map([...CYCLES, ...HALTED_LIKE].map(r => [r.flag, r]))
  const like = halted
    ? [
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
    : RUNNING_LIKE
  const range = (p10: number, p50: number, p90: number) => ({ p10, p50, p90 })
  return {
    team: 'HAR',
    weeks: few ? 4 : 22,
    features: few ? 10 : 32,
    metrics: {
      live: few ? 9 : 31,
      perWeek: few ? 9 / 4 : 31 / 22,
      ship: range(3, 5, 8),
      haltRate: few ? 3 / 9 : 12 / 31,
      rollouts: few ? 9 : 31,
      halted: few ? 3 : 12,
      restore: range(1.5, 2.4, 3.5),
    },
    coverage: {
      features: few ? 9 : 31,
      withHalts: few ? 7 : 26,
      silent: ['waffle', 'deployments'],
    },
    current: {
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
      prediction: few
        ? {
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
          }
        : {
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
          },
    },
    check: few ? { count: 0, inside: 0, rate: 0 } : { count: 22, inside: 19, rate: 19 / 22 },
    cycles: few ? CYCLES.slice(0, 9) : CYCLES,
  }
}
