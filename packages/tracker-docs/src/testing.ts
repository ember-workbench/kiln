// The team HAR of the design data set (Kiln design brief), as a team document. The tests of the
// views, the Jig stories and the app tests use it. For tests and stories only.
import type { DocEngine } from '@dovetail-ts/crdt'
import type { EstimateInput } from '@kiln/tracker'
import { ActorKind, Priority, ProjectHealth, ProjectStatus, RelationKind } from './enums.ts'
import { TeamDoc, type Author } from './team-doc.ts'

/** Noon UTC on 2026-12-07: the time of the HAR data set. */
export const HAR_NOW = Date.UTC(2026, 11, 7, 12)

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** The ID of the issue HAR-<n>: a UUID that the number gives. */
export const harId = (n: number): string =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`

export const ME = 'joegaudet'
export const DOKAFOR = 'dokafor'
export const AGENT_A = 'agent-a'

const who = (kind: ActorKind, id: string, at: number): Author => ({ actor: { kind, id }, at })
const person = (id: string, at: number) => who(ActorKind.Person, id, at)
const github = (at: number) => who(ActorKind.GitHub, 'github', at)
const benchdog = (at: number) => who(ActorKind.Benchdog, 'benchdog', at)
const agent = (at: number) => who(ActorKind.Agent, AGENT_A, at)

const PLAN = 'Playwright driver'
const CYCLE_4 = 'Cycle 4'

/** A move of the history: the state, the time before now, and the actor. */
type Move = [state: string, ago: number, by: (at: number) => Author]

interface Seed {
  n: number
  title: string
  priority: Priority
  estimate?: EstimateInput
  assignee?: string
  project?: string
  cycle?: string
  flag?: string
  created: Author
  moves: Move[]
}

const har67 = (now: number): Seed => ({
  n: 67,
  title: 'The rollout of fixtures.v2 halted: client errors 2.6%',
  priority: Priority.Urgent,
  flag: 'fixtures.v2',
  created: benchdog(now - 2 * HOUR),
  moves: [],
})

const har63 = (now: number): Seed => ({
  n: 63,
  title: 'The fixtures',
  priority: Priority.High,
  estimate: { min: 2, median: 3, max: 8 },
  assignee: DOKAFOR,
  project: PLAN,
  cycle: CYCLE_4,
  flag: 'driver.playwright',
  created: person(ME, now - 6 * DAY),
  moves: [
    ['todo', 5 * DAY, at => person(ME, at)],
    ['started', 20 * HOUR, github],
  ],
})

const har60 = (now: number): Seed => ({
  n: 60,
  title: 'The runner, on its own',
  priority: Priority.High,
  estimate: { min: 2, median: 3, max: 5 },
  assignee: DOKAFOR,
  project: PLAN,
  cycle: CYCLE_4,
  flag: 'driver.playwright',
  created: person(ME, now - 6 * DAY),
  moves: [
    ['todo', 5 * DAY, at => person(ME, at)],
    ['started', 3 * DAY, github],
    ['review', 1 * DAY, github],
  ],
})

const har61 = (now: number): Seed => ({
  n: 61,
  title: 'The driver interface',
  priority: Priority.High,
  estimate: { min: 3, median: 5, max: 8 },
  assignee: AGENT_A,
  project: PLAN,
  cycle: CYCLE_4,
  flag: 'driver.playwright',
  created: person(ME, now - 6 * DAY),
  moves: [
    ['todo', 5 * DAY, at => person(ME, at)],
    ['started', 5 * DAY, agent],
    ['review', 2 * DAY, agent],
  ],
})

const har62 = (now: number): Seed => ({
  n: 62,
  title: 'The Playwright driver',
  priority: Priority.High,
  estimate: { min: 3, median: 5, max: 13 },
  assignee: AGENT_A,
  project: PLAN,
  cycle: CYCLE_4,
  flag: 'driver.playwright',
  created: person(ME, now - 6 * DAY),
  moves: [
    ['todo', 5 * DAY, at => person(ME, at)],
    ['started', 5 * DAY, agent],
    ['review', 2 * DAY, agent],
  ],
})

const har64 = (now: number): Seed => ({
  n: 64,
  title: 'The guide of the driver',
  priority: Priority.Medium,
  estimate: { min: 1, median: 2, max: 5 },
  project: PLAN,
  cycle: CYCLE_4,
  created: person(ME, now - 5 * DAY),
  moves: [['todo', 5 * DAY, at => person(ME, at)]],
})

const har65 = (now: number): Seed => ({
  n: 65,
  title: 'Run the driver tests on Windows in CI',
  priority: Priority.Medium,
  estimate: { min: 3, median: 5, max: 8 },
  created: person(DOKAFOR, now - 3 * DAY),
  moves: [['todo', 3 * DAY, at => person(DOKAFOR, at)]],
})

const har59 = (now: number): Seed => ({
  n: 59,
  title: 'Install the Playwright browsers in the runner image',
  priority: Priority.High,
  estimate: { min: 2, median: 3, max: 5 },
  assignee: DOKAFOR,
  cycle: 'Cycle 3',
  flag: 'driver.playwright',
  created: person(ME, now - 8 * DAY),
  moves: [
    ['todo', 7 * DAY, at => person(ME, at)],
    ['started', 6 * DAY, github],
    ['review', 4 * DAY, github],
    ['done', 3 * DAY, github],
    ['in-release', 3 * DAY, github],
  ],
})

const har55 = (now: number): Seed => ({
  n: 55,
  title: 'Split the runner from the reporter',
  priority: Priority.High,
  estimate: { min: 3, median: 5, max: 8 },
  assignee: DOKAFOR,
  cycle: 'Cycle 3',
  flag: 'runner.split',
  created: person(ME, now - 14 * DAY),
  moves: [
    ['todo', 13 * DAY, at => person(ME, at)],
    ['started', 12 * DAY, github],
    ['review', 9 * DAY, github],
    ['done', 7 * DAY, github],
    ['in-release', 7 * DAY, github],
    ['live', 5 * DAY, benchdog],
  ],
})

/** The nine issues of the Issues board. */
const board = (now: number): Seed[] =>
  [har67, har63, har60, har61, har62, har64, har65, har59, har55].map(seed => seed(now))

/**
 * The older Live issues of HAR, as [min, median, max, build days], with estimates in days to
 * Live. Each one is Live 2 days after its merge. With HAR-55 they give the range check of the
 * board: 22 of 28 Live inside their range.
 */
const OLDER: [number, number, number, number][] = [
  ...[2, 2, 3, 4, 4, 4, 4, 5, 6, 7, 8, 8].map(
    build => [4, 6, 8, build] as [number, number, number, number],
  ),
  ...[1, 1, 2, 2, 2, 3, 4, 5].map(build => [4, 5, 6, build] as [number, number, number, number]),
  ...[1, 1, 1, 1, 2, 3, 3].map(build => [3, 4, 6, build] as [number, number, number, number]),
]

const OLDER_TITLES = [
  'Report the time of each step',
  'Retry a flaky step once',
  'Keep the trace of a failed run',
  'Read the config from harnessed.json',
  'Name each worker in the log',
  'Stop the run on the first failure',
  'Share one browser between two specs',
]

const BLOCKS: [number, number][] = [
  [60, 61],
  [61, 62],
  [62, 63],
  [62, 64],
]

/**
 * The team HAR of the design data set on `engine`: the nine issues of the Issues board, their
 * history and blockers, and 27 older Live issues for the hints and the range check. The server
 * gave each key. Each time is before `now`: the demo of the site gives its own clock.
 */
export function harTeam(engine: DocEngine, now: number = HAR_NOW): TeamDoc {
  const doc = new TeamDoc(engine.create())
  doc.createTeam({ name: 'Harnessed' }, person(ME, now - 120 * DAY))
  doc.giveTeamKey('HAR')
  const add = (seed: Seed) => {
    const id = harId(seed.n)
    doc.createIssue(
      {
        id,
        title: seed.title,
        priority: seed.priority,
        ...(seed.estimate ? { estimate: seed.estimate } : {}),
      },
      seed.created,
    )
    const fields = {
      assignee: seed.assignee,
      project: seed.project,
      cycle: seed.cycle,
      flag: seed.flag,
    }
    for (const [field, value] of Object.entries(fields))
      if (value) doc.set(id, field as 'assignee', value, seed.created)
    for (const [state, ago, by] of seed.moves) doc.move(id, state, by(now - ago))
    doc.giveKey(id, `HAR-${seed.n}`)
  }
  // The older Live issues of Cycle 3: with HAR-59 and HAR-55, its medians are 21 of 24 days.
  const cycle3 = new Set([14, 24, 25])
  OLDER.forEach(([min, median, max, build], i) => {
    const start = now - (100 - 2 * i) * DAY
    const merged = build * DAY
    add({
      n: 27 + i,
      title: OLDER_TITLES[i % OLDER_TITLES.length]!,
      priority: Priority.Medium,
      estimate: { min, median, max },
      assignee: DOKAFOR,
      ...(cycle3.has(i) ? { cycle: 'Cycle 3' } : {}),
      created: person(ME, start - DAY),
      moves: [
        ['todo', now - start + DAY / 2, at => person(ME, at)],
        ['started', now - start, github],
        ['review', now - start - merged / 2, github],
        ['done', now - start - merged, github],
        ['in-release', now - start - merged, github],
        ['live', now - start - merged - 2 * DAY, benchdog],
      ],
    })
  })
  for (const seed of board(now)) add(seed)
  planning(doc, now)
  for (const [from, to] of BLOCKS)
    doc.relate(harId(from), RelationKind.Blocks, harId(to), person(ME, now - 5 * DAY))
  return doc
}

/** The ID of the project Playwright driver of the HAR data set. */
export const HAR_PROJECT = '00000000-0000-4000-9000-000000000001'

/**
 * The projects, the initiative and the cycles of HAR (Tracker WI-22): the cycles of the Issues
 * board have a capacity of 24 points.
 */
function planning(doc: TeamDoc, now: number) {
  const at = (days: number) => person(ME, now - days * DAY)
  const initiative = doc.createInitiative({ name: 'Browsers' }, at(30))
  doc.createCycle({ name: 'Cycle 3', start: '2026-11-17', end: '2026-11-30', capacity: 24 }, at(21))
  doc.createCycle({ name: 'Cycle 4', start: '2026-12-01', end: '2026-12-14', capacity: 24 }, at(7))
  doc.createCycle({ name: 'Cycle 5', start: '2026-12-15', end: '2026-12-28', capacity: 24 }, at(1))
  // A fixed ID, so a test or a story can open the project.
  for (const [field, value] of Object.entries({
    name: PLAN,
    lead: ME,
    status: ProjectStatus.Started.value,
    initiative,
    repos: ['joegaudet/harnessed'],
    createdAt: now - 6 * DAY,
    createdBy: ME,
  }))
    doc.doc.map('projects').set(`${HAR_PROJECT}/${field}`, value)
  doc.saveMilestone(HAR_PROJECT, { name: 'Chromium', target: '2026-12-11' }, at(6))
  doc.saveMilestone(HAR_PROJECT, { name: 'WebKit and Firefox', target: '2026-12-24' }, at(6))
  doc.postUpdate(
    HAR_PROJECT,
    {
      health: ProjectHealth.OnTrack,
      body: 'HAR-60 is ready to merge. HAR-61 and HAR-62 wait for review.',
    },
    at(1),
  )
  doc.createProject({ name: 'Reporter', lead: DOKAFOR }, person(DOKAFOR, now - 2 * DAY))
}
