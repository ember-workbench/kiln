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

const MINUTE = 60_000

/** The flags of production: driver.playwright is in its rollout, or halted. */
const productionFlags = (options: Options) => [
  options.scenario === 'halted'
    ? benchdog('driver.playwright', 0, 'halted')
    : benchdog('driver.playwright', options.exposure ?? 0.25, 'rolling-out'),
  benchdog('runner.split', 1, 'live'),
  benchdog('driver.webkit', 0, 'on', ['owners']),
  benchdog('fixtures.v2', 0, 'off'),
  benchdog('reporter.html', 1, 'stale'),
  waffle('flag:checkout.v2', 0.25, 'partial'),
  ...(options.waffle === 'one'
    ? []
    : [waffle('switch:maintenance', 0, 'off'), waffle('sample:log.sample', 0.125, 'partial')]),
]

/** The flags of an environment before production. */
const earlyFlags = () => [
  benchdog('driver.playwright', 1, 'on'),
  benchdog('runner.split', 1, 'on'),
  benchdog('driver.webkit', 1, 'on'),
  benchdog('fixtures.v2', 0, 'off'),
  benchdog('reporter.html', 1, 'on'),
]

/** An entry of the audit log of Benchdog, as a row. */
type AuditRow = [
  action: string,
  flag: string,
  actor: string,
  ago: number,
  before: number | null,
  after: number | null,
  reason: string,
]

const HALT_ROW: AuditRow = [
  'flag.kill',
  'driver.playwright',
  'Kiln',
  10 * MINUTE,
  0.25,
  0,
  'joegaudet halted driver.playwright in Kiln',
]

const AUDIT_ROWS: AuditRow[] = [
  [
    'flag.update',
    'driver.playwright',
    'Kiln',
    2 * HOUR,
    0.05,
    0.25,
    'joegaudet stepped driver.playwright to 25% in Kiln',
  ],
  ['flag.update', 'fixtures.v2', 'Joe Gaudet', DAY, 0, 0, 'Off until #145 merges'],
  ['flag.create', 'driver.webkit', 'Joe Gaudet', 2 * DAY, null, 0, 'For the group owners'],
  ['flag.update', 'runner.split', 'Joe Gaudet', 4 * DAY, 0.5, 1, 'All guards held'],
]

/** The audit log of production, newest first. */
const auditOf = (halted: boolean) =>
  [...(halted ? [HALT_ROW] : []), ...AUDIT_ROWS].map(
    ([action, flag, actor, ago, before, after, reason]) => ({
      action,
      flag,
      actor,
      reason,
      at: at(ago),
      before,
      after,
    }),
  )

/** The issues that Kiln filed in the team OPS, newest first. */
const filedOf = (halted: boolean) => {
  const rollout = {
    key: 'OPS-7',
    team: 'OPS',
    title: 'The rollout of driver.playwright halted: flake rate 3.1%',
    state: 'Triage',
    category: 'triage',
    priority: 'urgent',
    kind: 'rollout-halted',
    likelyDays: null,
    at: at(10 * MINUTE),
  }
  const stale = {
    key: 'OPS-4',
    team: 'OPS',
    title: 'Remove the flag reporter.html',
    state: 'Backlog',
    category: 'backlog',
    priority: 'low',
    kind: 'stale-flag',
    likelyDays: 1,
    at: at(3 * DAY),
  }
  return halted ? [rollout, stale] : [stale]
}

/** The raw answer of GET /operate, as the server sends it. */
export function operateAnswer(options: Options = {}): Record<string, unknown> {
  const environment = options.environment ?? 'production'
  const halted = options.scenario === 'halted'
  const production = environment === 'production'
  return {
    environment,
    environments: ['development', 'beta', 'production'],
    filed: filedOf(halted),
    flags: production ? productionFlags(options) : earlyFlags(),
    audit: production ? auditOf(halted) : [],
    sources: [
      { kind: 'benchdog', connected: true, via: null, polledAt: null, error: null },
      { kind: 'waffle', connected: true, via: 'database', polledAt: at(2 * MINUTE), error: null },
      { kind: 'deployments', connected: true, via: null, polledAt: null, error: null },
    ],
  }
}
