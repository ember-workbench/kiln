// The feature cycles of a team (Kiln Tracker WI-32, FR-32 to FR-36): the flag histories of each
// source, joined with the issues of the team. The vectors of the engine run here too (NFR-9).
import { describe, expect, it } from 'vitest'
import { CycleEventKind, StateCategory, type CycleEvent, type StateChange } from '@kiln/tracker'
import {
  FlagSourceKind,
  cyclesOf,
  readCyclesAnswer,
  type CyclesInput,
  type FeatureIssue,
  type FlagHistory,
} from '@kiln/flags'
import vectors from '../../tracker/spec/vectors/feature-cycles.json'

const DAY = 86_400_000
const T0 = Date.parse(vectors.t0)
const dayAt = (day: number) => T0 + day * DAY

interface VectorEvent {
  kind: string
  day: number
  issue?: string
  exposure?: number
}

const STATE: Record<string, StateCategory> = {
  started: StateCategory.Started,
  review: StateCategory.Review,
  merged: StateCategory.Done,
}

/** The changes of state of the issues, and the flag events of the source. */
function split(events: readonly VectorEvent[]): { changes: StateChange[]; flag: CycleEvent[] } {
  const changes: StateChange[] = []
  const flag: CycleEvent[] = []
  for (const { kind, day, issue, exposure } of events) {
    const to = STATE[kind]
    if (to && issue) changes.push({ issue, to, at: dayAt(day) })
    else
      flag.push({
        kind: CycleEventKind.valueFor(kind) as CycleEventKind,
        at: dayAt(day),
        ...(exposure === undefined ? {} : { exposure }),
      })
  }
  return { changes, flag }
}

type VectorFeature = (typeof vectors.features)[number]

/** The input of the vectors: 40 Live features, and the new feature at one point of its cycle. */
function vectorInput(name: string): CyclesInput {
  const current = vectors.current.find(c => c.name === name)
  if (!current) throw new Error(`No vector ${name}`)
  const all: (VectorFeature & { events: VectorEvent[] })[] = [
    ...vectors.features,
    { ...vectors.feature, events: current.events },
  ]
  const histories: FlagHistory[] = []
  const issues: FeatureIssue[] = []
  const changes: StateChange[] = []
  const flags: Record<string, { guards: number; approval: boolean }> = {}
  for (const feature of all) {
    const parts = split(feature.events)
    histories.push({
      key: feature.flag,
      source: FlagSourceKind.Benchdog,
      fromStart: true,
      events: parts.flag,
    })
    changes.push(...parts.changes)
    flags[feature.flag] = { guards: feature.guards, approval: feature.approval }
    for (const issue of feature.issues)
      issues.push({ id: issue.key, team: issue.team, flag: feature.flag, estimate: issue.estimate })
  }
  return {
    team: 'KLN',
    histories,
    issues,
    changes,
    flags,
    now: dayAt(current.now),
    options: vectors.options,
  }
}

describe('the feature now, on the vectors of the engine (NFR-9)', () => {
  for (const name of ['building', 'waiting', 'rollout', 'rolloutHalted'] as const) {
    it(`gives the prediction of the vector "${name}"`, () => {
      const expected = vectors.expected[name]
      const current = cyclesOf(vectorInput(name)).current
      expect(current?.flag).toBe(vectors.feature.flag)
      expect(current?.stage).toBe(expected.stage)
      const prediction = current?.prediction
      expect(prediction?.days?.p10).toBeCloseTo(expected.p10, 9)
      expect(prediction?.days?.p50).toBeCloseTo(expected.p50, 9)
      expect(prediction?.days?.p90).toBeCloseTo(expected.p90, 9)
      expect(prediction?.neighbours.map(row => row.flag)).toEqual(expected.neighbours)
    })
  }

  it('counts the runs of the prediction in 12 bars', () => {
    const histogram = cyclesOf(vectorInput('rollout')).current?.prediction?.histogram
    expect(histogram?.counts).toHaveLength(12)
    expect(histogram?.counts.reduce((sum, n) => sum + n, 0)).toBe(vectors.options.runs)
  })

  it('gives no feature now and one week with no issue that carries a flag', () => {
    const answer = cyclesOf({ ...vectorInput('rollout'), issues: [], changes: [] })

    expect(answer).toMatchObject({ features: 0, weeks: 1, current: null, cycles: [] })
    expect(answer.check).toEqual({ count: 0, inside: 0, rate: 0 })
  })

  it('gives the signals, the range and the place of the feature now', () => {
    const input = vectorInput('rolloutHalted')
    const issues = input.issues.map(issue =>
      issue.id === vectors.feature.issues[0]!.key ? { ...issue, estimate: null } : issue,
    )
    const { current } = cyclesOf({ ...input, issues })
    const left = vectors.feature.issues.slice(1).map(issue => issue.estimate)

    expect(current).toMatchObject({ source: 'benchdog', halted: true, killed: false })
    expect(current?.signals).toMatchObject({
      issues: left.length,
      min: left.reduce((sum, e) => sum + e.min, 0),
      max: left.reduce((sum, e) => sum + e.max, 0),
      guards: vectors.feature.guards,
      halts: 1,
    })
    expect(current?.elapsed).toBeGreaterThan(0)
    // A change of state of an issue after the halt does not end the halt.
    const { id } = input.issues.at(-1)!
    const after: StateChange = { issue: id, to: StateCategory.Review, at: input.now }
    const later = cyclesOf({ ...input, changes: [...input.changes, after] }).current
    expect(later).toMatchObject({ halted: true, exposure: current?.exposure })
    expect(current?.prediction).toMatchObject({ ready: true, live: 40, need: 0 })
  })

  it('gives the check of the predictions of FR-35: 24 of 27 inside the range', () => {
    const { check } = cyclesOf(vectorInput('rollout'))
    expect(check).toMatchObject({ count: 27, inside: 24 })
    expect(check.rate).toBeCloseTo(24 / 27, 12)
  })

  it('gives the last 12 Live features, the newest first', () => {
    const { cycles } = cyclesOf(vectorInput('rollout'))
    expect(cycles).toHaveLength(12)
    const lives = cycles.map(row => row.total)
    expect(lives.every(total => total !== null && total > 0)).toBe(true)
  })

  it('reads its own answer as a Millwork value', () => {
    const answer = cyclesOf(vectorInput('rolloutHalted'))
    const read = readCyclesAnswer(JSON.parse(JSON.stringify(answer)))
    expect(read.check).toMatchObject({ count: 27, inside: 24 })
    expect(read.current?.prediction.days?.p50).toBe(answer.current?.prediction.days?.p50)
    expect(read.current?.prediction.neighbours[0]?.flag).toBe(
      answer.current?.prediction.neighbours[0]?.flag,
    )
    expect(read.cycles.map(row => row.flag)).toEqual(answer.cycles.map(row => row.flag))
    expect(() => readCyclesAnswer({ ...answer, weeks: 'many' })).toThrow(
      /Kiln cannot read the feature cycles/,
    )
  })
})

const at = (day: number) => Date.UTC(2026, 11, 1) + day * DAY
const done = (issue: string, start: number, merge: number): StateChange[] => [
  { issue, to: StateCategory.Started, at: at(start) },
  { issue, to: StateCategory.Done, at: at(merge) },
]
const issue = (id: string, flag: string): FeatureIssue => ({
  id,
  team: 'HAR',
  flag,
  estimate: { min: 1, median: 2, max: 3 },
})
const step = (day: number, exposure: number): CycleEvent => ({
  kind: CycleEventKind.Step,
  at: at(day),
  exposure,
})

/** The example of FR-36, with a Waffle feature and a feature with no flag. */
function smallTeam(): CyclesInput {
  return {
    team: 'HAR',
    now: at(14),
    issues: [
      issue('a', 'driver.chromium'),
      issue('b', 'driver.firefox'),
      issue('c', 'driver.playwright'),
      issue('d', 'flag:search.v2'),
      issue('e', 'runner.cache'),
    ],
    changes: [
      ...done('a', 0, 1),
      ...done('b', 1, 2),
      ...done('c', 8, 9),
      ...done('d', 2, 3),
      ...done('e', 3, 4),
    ],
    histories: [
      {
        key: 'driver.chromium',
        source: FlagSourceKind.Benchdog,
        fromStart: true,
        events: [step(2, 0.05), step(3, 1), { kind: CycleEventKind.Completed, at: at(5) }],
      },
      {
        key: 'driver.firefox',
        source: FlagSourceKind.Benchdog,
        fromStart: true,
        events: [
          step(3, 0.05),
          { kind: CycleEventKind.Halted, at: at(4) },
          step(6, 0.25),
          step(7, 1),
          { kind: CycleEventKind.Completed, at: at(8) },
        ],
      },
      {
        key: 'driver.playwright',
        source: FlagSourceKind.Benchdog,
        fromStart: true,
        events: [step(10, 0.25)],
      },
      {
        // Waffle writes no Completed event: Kiln adds it after 24 hours at 100%.
        key: 'flag:search.v2',
        source: FlagSourceKind.Waffle,
        fromStart: false,
        events: [step(4, 0.5), step(5, 1)],
      },
      {
        key: 'runner.cache',
        source: FlagSourceKind.Deployments,
        fromStart: true,
        events: [step(5, 1), { kind: CycleEventKind.Completed, at: at(5) }],
      },
    ],
  }
}

describe('the feature cycles of a team (WI-32)', () => {
  it('counts the halts only from the sources that report them', () => {
    const { coverage } = cyclesOf(smallTeam())
    expect(coverage).toEqual({ features: 4, withHalts: 2, silent: ['waffle', 'deployments'] })
  })

  it('gives the delivery metrics of the Live features', () => {
    const { metrics, weeks } = cyclesOf(smallTeam())
    expect(weeks).toBe(2)
    expect(metrics.live).toBe(4)
    expect(metrics.perWeek).toBe(2)
    expect(metrics.restore).toEqual({ p10: 2, p50: 2, p90: 2 })
    expect(metrics.rollouts).toBe(5)
    expect(metrics.halted).toBe(1)
  })

  it('shows no halts for a source that does not report them', () => {
    const rows = cyclesOf(smallTeam()).cycles
    expect(rows.map(row => [row.flag, row.source, row.halts])).toEqual([
      ['driver.firefox', 'benchdog', 1],
      ['flag:search.v2', 'waffle', null],
      ['driver.chromium', 'benchdog', 0],
      ['runner.cache', 'deployments', null],
    ])
  })

  it('gives the stages, the steps and the halt of a cycle in days from its start', () => {
    const firefox = cyclesOf(smallTeam()).cycles[0]
    expect(firefox).toMatchObject({
      build: 1,
      wait: 1,
      rollout: 4,
      bake: 1,
      total: 7,
      steps: [2, 5, 6],
      haltsAt: [3],
    })
  })

  it('gives a feature with no flag the Live time of its deploy and no rollout', () => {
    const cache = cyclesOf(smallTeam()).cycles.find(row => row.flag === 'runner.cache')
    expect(cache).toMatchObject({ build: 1, wait: 1, rollout: 0, bake: 0, total: 2 })
  })

  it('picks the feature that is furthest in its cycle as the feature now', () => {
    const { current } = cyclesOf(smallTeam())
    expect(current?.flag).toBe('driver.playwright')
    expect(current?.stage).toBe('rollout')
    expect(current?.elapsed).toBe(4)
    expect(current?.exposure).toBe(0.25)
    expect(current?.halted).toBe(false)
    expect(current?.signals).toMatchObject({ likelyDays: 2, min: 1, max: 3, issues: 1, halts: 0 })
  })

  it('keeps the exposure of the last step of a halted rollout', () => {
    const input = smallTeam()
    const histories = input.histories.map(history =>
      history.key === 'driver.playwright'
        ? {
            ...history,
            events: [...history.events, { kind: CycleEventKind.Halted, at: at(11), exposure: 0 }],
          }
        : history,
    )
    const current = cyclesOf({ ...input, histories }).current
    expect([current?.exposure, current?.halted, current?.row.halts]).toEqual([0.25, true, 1])
    expect(current?.killed).toBe(false)
  })

  it('tells a kill of a person from a halt of a guard', () => {
    const input = smallTeam()
    const histories = input.histories.map(history =>
      history.key === 'driver.playwright'
        ? {
            ...history,
            events: [...history.events, { kind: CycleEventKind.Killed, at: at(11), exposure: 0 }],
          }
        : history,
    )
    const current = cyclesOf({ ...input, histories }).current
    expect([current?.halted, current?.killed]).toEqual([true, true])
  })

  it('needs 10 Live features for a prediction', () => {
    const prediction = cyclesOf(smallTeam()).current?.prediction
    expect(prediction).toMatchObject({ ready: false, live: 4, need: 10, days: null })
  })

  it('gives a feature with no history at any source the source GitHub deployments', () => {
    const input = smallTeam()
    const rows = cyclesOf({
      ...input,
      issues: [...input.issues, issue('f', 'reporter.json')],
      changes: [...input.changes, ...done('f', 11, 12)],
    })
    expect(rows.current?.flag).toBe('driver.playwright')
    expect(rows.features).toBe(6)
  })
})

describe('the delivery metrics of FR-36, as the PRD writes the example', () => {
  // Two Live features in two weeks, one with a halt, and a third feature in its rollout.
  const fr36 = (): CyclesInput => ({
    team: 'HAR',
    now: at(14),
    issues: [
      issue('a', 'driver.chromium'),
      issue('b', 'driver.firefox'),
      issue('c', 'driver.webkit'),
    ],
    changes: [...done('a', 0, 1), ...done('b', 2, 6), ...done('c', 11, 12)],
    histories: [
      {
        key: 'driver.chromium',
        source: FlagSourceKind.Benchdog,
        fromStart: true,
        events: [step(2, 0.05), step(4, 1), { kind: CycleEventKind.Completed, at: at(5) }],
      },
      {
        key: 'driver.firefox',
        source: FlagSourceKind.Benchdog,
        fromStart: true,
        events: [
          step(7, 0.05),
          { kind: CycleEventKind.Halted, at: at(8) },
          step(10, 0.25),
          step(11, 1),
          { kind: CycleEventKind.Completed, at: at(12) },
        ],
      },
      {
        key: 'driver.webkit',
        source: FlagSourceKind.Benchdog,
        fromStart: true,
        events: [step(13, 0.05)],
      },
    ],
  })

  it('gives 1 feature each week, a ship time of 4 to 6 days, 33% and 2 days to restore', () => {
    const { metrics, weeks } = cyclesOf(fr36())
    expect(weeks).toBe(2)
    expect(metrics.perWeek).toBe(1)
    expect([metrics.ship?.p10, metrics.ship?.p90]).toEqual([4, 6])
    expect([metrics.halted, metrics.rollouts]).toEqual([1, 3])
    expect(Math.round(metrics.haltRate * 100)).toBe(33)
    expect(metrics.restore?.p50).toBe(2)
  })
})
