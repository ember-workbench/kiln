// The answer of GET /operate of the Kiln server for the stories and the tests of Operate (Kiln
// Tracker WI-6). It is the data set of the Operate design board: the Benchdog flags of
// joegaudet/harnessed and the Waffle flags of harnessed-web.

const T0 = Date.UTC(2026, 11, 6, 21, 0, 0)
const at = (msBefore: number) => new Date(T0 - msBefore).toISOString()
const HOUR = 3_600_000
const DAY = 24 * HOUR
const ADMIN = 'https://harnessed-web.example.com/admin/waffle'

/** The time of the answer: 2026-12-06 21:00 UTC. */
export const OPERATE_NOW = T0

interface Options {
  environment?: string
  /** The rollout of driver.playwright: at 25%, or halted at 25%. */
  scenario?: 'running' | 'halted'
  /** The Waffle flags of production: the three of the stories, or the one of the board. */
  waffle?: 'all' | 'one'
  /** The share of the rollout of driver.playwright when it runs: 0.25 by default. */
  exposure?: number
}

/** The raw answer of GET /operate, as the server sends it. */
export function operateAnswer(options: Options = {}): Record<string, unknown> {
  const environment = options.environment ?? 'production'
  const halted = options.scenario === 'halted'
  const production = environment === 'production'
  const benchdog = (key: string, exposure: number, status: string, groups: string[] = []) => ({
    key,
    source: 'benchdog',
    exposure,
    groups,
    status,
    link: null,
  })
  const waffle = (key: string, exposure: number, status: string) => ({
    key,
    source: 'waffle',
    exposure,
    groups: [],
    status,
    link: `${ADMIN}/${key.slice(0, key.indexOf(':'))}/`,
  })
  const flags = production
    ? [
        halted
          ? benchdog('driver.playwright', 0, 'halted')
          : benchdog('driver.playwright', options.exposure ?? 0.25, 'rolling-out'),
        benchdog('runner.split', 1, 'live'),
        benchdog('driver.webkit', 0, 'on', ['owners']),
        benchdog('fixtures.v2', 0, 'off'),
        benchdog('reporter.html', 1, 'stale'),
        waffle('flag:checkout.v2', 0.25, 'partial'),
        ...(options.waffle === 'one'
          ? []
          : [
              waffle('switch:maintenance', 0, 'off'),
              waffle('sample:log.sample', 0.125, 'partial'),
            ]),
      ]
    : [
        benchdog('driver.playwright', 1, 'on'),
        benchdog('runner.split', 1, 'on'),
        benchdog('driver.webkit', 1, 'on'),
        benchdog('fixtures.v2', 0, 'off'),
        benchdog('reporter.html', 1, 'on'),
      ]
  const entry = (
    action: string,
    flag: string,
    actor: string,
    ago: number,
    before: number | null,
    after: number | null,
    reason: string,
  ) => ({ action, flag, actor, reason, at: at(ago), before, after })
  const audit = [
    ...(halted
      ? [
          entry(
            'flag.kill',
            'driver.playwright',
            'Kiln',
            10 * 60_000,
            0.25,
            0,
            'joegaudet halted driver.playwright in Kiln',
          ),
        ]
      : []),
    entry(
      'flag.update',
      'driver.playwright',
      'Kiln',
      2 * HOUR,
      0.05,
      0.25,
      'joegaudet stepped driver.playwright to 25% in Kiln',
    ),
    entry('flag.update', 'fixtures.v2', 'Joe Gaudet', DAY, 0, 0, 'Off until #145 merges'),
    entry('flag.create', 'driver.webkit', 'Joe Gaudet', 2 * DAY, null, 0, 'For the group owners'),
    entry('flag.update', 'runner.split', 'Joe Gaudet', 4 * DAY, 0.5, 1, 'All guards held'),
  ]
  const ops = (
    n: number,
    title: string,
    state: string,
    category: string,
    priority: string,
    kind: string,
    likelyDays: number | null,
    ago: number,
  ) => ({
    key: `OPS-${n}`,
    team: 'OPS',
    title,
    state,
    category,
    priority,
    kind,
    likelyDays,
    at: at(ago),
  })
  const filed = [
    ...(halted
      ? [
          ops(
            7,
            'The rollout of driver.playwright halted: flake rate 3.1%',
            'Triage',
            'triage',
            'urgent',
            'rollout-halted',
            null,
            10 * 60_000,
          ),
        ]
      : []),
    ops(4, 'Remove the flag reporter.html', 'Backlog', 'backlog', 'low', 'stale-flag', 1, 3 * DAY),
  ]
  return {
    environment,
    environments: ['development', 'beta', 'production'],
    filed,
    flags,
    audit: production ? audit : [],
    sources: [
      { kind: 'benchdog', connected: true, via: null, polledAt: null, error: null },
      { kind: 'waffle', connected: true, via: 'database', polledAt: at(2 * 60_000), error: null },
      { kind: 'deployments', connected: true, via: null, polledAt: null, error: null },
    ],
  }
}
