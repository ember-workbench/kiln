import { describe, expect, it } from 'vitest'
import {
  CycleEventKind,
  CycleStage,
  StateCategory,
  cycleEventOfAudit,
  cycleEventOfState,
  deliveryMetrics,
  exposureOf,
  featureCycle,
  type CycleEvent,
} from '@kiln/tracker'

const DAY = 86_400_000
const T0 = Date.UTC(2026, 11, 1)
const at = (day: number) => T0 + day * DAY

const started = (day: number, issue = 'KLN-1'): CycleEvent => ({
  kind: CycleEventKind.Started,
  at: at(day),
  issue,
})
const review = (day: number, issue = 'KLN-1'): CycleEvent => ({
  kind: CycleEventKind.Review,
  at: at(day),
  issue,
})
const merged = (day: number, issue = 'KLN-1'): CycleEvent => ({
  kind: CycleEventKind.Merged,
  at: at(day),
  issue,
})
const step = (day: number, exposure: number): CycleEvent => ({
  kind: CycleEventKind.Step,
  at: at(day),
  exposure,
})
const halted = (day: number): CycleEvent => ({
  kind: CycleEventKind.Halted,
  at: at(day),
  exposure: 0,
})
const killed = (day: number): CycleEvent => ({
  kind: CycleEventKind.Killed,
  at: at(day),
  exposure: 0,
})
const completed = (day: number): CycleEvent => ({ kind: CycleEventKind.Completed, at: at(day) })
const removed = (day: number): CycleEvent => ({ kind: CycleEventKind.Removed, at: at(day) })

/** A feature that goes from the first start to the removal of its flag with no halt. */
const clean = [
  started(0),
  review(2),
  merged(3),
  step(4, 0.05),
  step(5, 0.25),
  step(6, 1),
  completed(7),
  removed(20),
]

describe('the exposure of a Benchdog flag (Kiln Tracker FR-32)', () => {
  it('is 0 for a flag that is off, and 1 for an open boolean gate', () => {
    expect(exposureOf({ enabled: false, gates: { boolean: true } })).toBe(0)
    expect(exposureOf({ enabled: true, gates: { boolean: true } })).toBe(1)
    expect(exposureOf({ gates: { boolean: true } })).toBe(1)
  })

  it('is the share of the percentage-of-actors gate', () => {
    expect(exposureOf({ enabled: true, gates: { percentageOfActors: 25 } })).toBe(0.25)
    expect(exposureOf({ enabled: true, gates: { percentageOfActors: 150 } })).toBe(1)
  })

  it('is the weight of the variations that are not the off variation', () => {
    expect(
      exposureOf({
        enabled: true,
        offVariation: 'off',
        fallthrough: {
          rollout: [
            { variation: 'on', weight: 30 },
            { variation: 'off', weight: 70 },
          ],
        },
      }),
    ).toBeCloseTo(0.3, 12)
    expect(exposureOf({ offVariation: 'off', fallthrough: { variation: 'on' } })).toBe(1)
    expect(exposureOf({ offVariation: 'off', fallthrough: { variation: 'off' } })).toBe(0)
  })

  it('is 0 for a rollout with no weight, and 1 for a variation that is on', () => {
    expect(exposureOf({ fallthrough: { rollout: [{ variation: 'on', weight: 0 }] } })).toBe(0)
    expect(exposureOf({ fallthrough: { variation: 'on' } })).toBe(1)
    expect(exposureOf({ offVariation: 'a', fallthrough: { variation: 'a' } })).toBe(0)
  })

  it('takes the larger of the gate and the fallthrough, from 0 to 1', () => {
    const fallthrough = {
      rollout: [
        { variation: 'on', weight: 1 },
        { variation: 'off', weight: 3 },
      ],
    }

    expect(exposureOf({ gates: { percentageOfActors: 10 }, fallthrough })).toBe(0.25)
    expect(exposureOf({ gates: { percentageOfActors: 50 }, fallthrough })).toBe(0.5)
    expect(exposureOf({ gates: { percentageOfActors: 400 } })).toBe(1)
  })

  it('is 0 with no flag and with no open gate', () => {
    expect(exposureOf(null)).toBe(0)
    expect(exposureOf({ enabled: true, gates: { groups: ['owners'] } })).toBe(0)
  })
})

describe('the events of a cycle from the Benchdog audit log (FR-32)', () => {
  const entry = (
    action: string,
    before: object | null,
    after: object | null,
    environment = 'production',
  ) => ({
    action,
    at: '2026-12-05T10:00:00.000Z',
    environment,
    flag: 'tracker.story-stick',
    before,
    after,
  })
  const at25 = { enabled: true, gates: { percentageOfActors: 25 } }
  const at5 = { enabled: true, gates: { percentageOfActors: 5 } }

  it('makes a step when a change of the flag changes its exposure in production', () => {
    expect(cycleEventOfAudit(entry('flag.update', at5, at25))).toEqual({
      kind: CycleEventKind.Step,
      at: Date.parse('2026-12-05T10:00:00.000Z'),
      exposure: 0.25,
    })
    expect(
      cycleEventOfAudit(entry('schedule.apply', at25, { enabled: true, gates: { boolean: true } })),
    ).toMatchObject({ kind: CycleEventKind.Step, exposure: 1 })
  })

  it('reads each change of a flag as a step, and no other action', () => {
    const entry = { at: '2026-12-01T00:00:00Z', environment: 'production', flag: 'a' }
    const on = { gates: { boolean: true } }

    for (const action of [
      'flag.create',
      'flag.update',
      'flag.promote',
      'schedule.apply',
      'rollout.step',
    ])
      expect(cycleEventOfAudit({ ...entry, action, before: null, after: on }), action).toEqual({
        kind: CycleEventKind.Step,
        at: Date.parse(entry.at),
        exposure: 1,
      })
    expect(cycleEventOfAudit({ ...entry, action: 'flag.archive', after: on })).toBeNull()
    expect(cycleEventOfAudit({ ...entry, flag: '', action: 'flag.create', after: on })).toBeNull()
  })

  it('ignores a change that keeps the exposure, and each change outside production', () => {
    expect(cycleEventOfAudit(entry('flag.update', at25, { ...at25, tags: ['tracker'] }))).toBeNull()
    expect(cycleEventOfAudit(entry('flag.update', at5, at25, 'staging'))).toBeNull()
    expect(cycleEventOfAudit(entry('approval.request', null, null))).toBeNull()
  })

  it('reads a halt, a kill, Live and the removal of the flag', () => {
    expect(
      cycleEventOfAudit(
        entry('rollout.halted', at25, { enabled: true, gates: { percentageOfActors: 0 } }),
      ),
    ).toMatchObject({ kind: CycleEventKind.Halted, exposure: 0 })
    expect(cycleEventOfAudit(entry('flag.kill', at25, { ...at25, enabled: false }))).toMatchObject({
      kind: CycleEventKind.Killed,
      exposure: 0,
    })
    expect(cycleEventOfAudit(entry('rollout.completed', null, null))).toMatchObject({
      kind: CycleEventKind.Completed,
    })
    expect(cycleEventOfAudit(entry('flag.delete', at25, null))).toMatchObject({
      kind: CycleEventKind.Removed,
    })
  })

  it('reads the start, the review and the merge from the changes of state', () => {
    const change = (to: StateCategory) => ({ issue: 'KLN-7', to, at: at(1) })

    expect(cycleEventOfState(change(StateCategory.Started))).toEqual({
      kind: CycleEventKind.Started,
      at: at(1),
      issue: 'KLN-7',
    })
    expect(cycleEventOfState(change(StateCategory.Review))?.kind).toBe(CycleEventKind.Review)
    expect(cycleEventOfState(change(StateCategory.Done))?.kind).toBe(CycleEventKind.Merged)
    expect(cycleEventOfState(change(StateCategory.Todo))).toBeNull()
  })
})

describe('the cycle of a feature (FR-32)', () => {
  it('measures each stage of a clean cycle, in calendar days', () => {
    const cycle = featureCycle(clean)

    expect(cycle.stage).toBe(CycleStage.Removed)
    expect(cycle.days).toEqual({ build: 3, wait: 1, rollout: 2, bake: 1, cleanup: 13 })
    expect(cycle.ship).toBe(4)
    expect(cycle.signals).toEqual({ steps: 3, halts: 0, kills: 0, fixes: 0, restore: [] })
  })

  it('counts a halt, the fix after it and the time to restore, inside the rollout', () => {
    const cycle = featureCycle([
      started(0),
      merged(3),
      step(4, 0.25),
      halted(5),
      merged(6, 'KLN-2'),
      step(7, 0.25),
      step(8, 1),
      completed(9),
    ])

    expect(cycle.stage).toBe(CycleStage.Live)
    expect(cycle.days).toEqual({ build: 3, wait: 1, rollout: 4, bake: 1, cleanup: null })
    expect(cycle.ship).toBe(6)
    expect(cycle.signals).toEqual({ steps: 3, halts: 1, kills: 0, fixes: 1, restore: [2] })
  })

  it('starts the bake again after a halt at 100%', () => {
    const cycle = featureCycle([
      started(0),
      merged(3),
      step(4, 0.25),
      step(6, 1),
      halted(6.5),
      step(7, 0.5),
      step(8, 1),
      completed(9),
    ])

    expect(cycle.days.rollout).toBe(4)
    expect(cycle.days.bake).toBe(1)
  })

  it('counts a kill as a halt of its own kind', () => {
    const cycle = featureCycle([
      started(0),
      merged(1),
      step(2, 1),
      killed(2.5),
      step(3.5, 1),
      completed(4.5),
    ])

    expect(cycle.signals.kills).toBe(1)
    expect(cycle.signals.halts).toBe(0)
    expect(cycle.signals.restore).toEqual([1])
  })

  it('stays in Build until each issue of the feature has merged', () => {
    const issues = ['KLN-1', 'KLN-2']
    const building = featureCycle([started(0), started(1, 'KLN-2'), merged(2)], { issues })

    expect(building.stage).toBe(CycleStage.Build)
    expect(building.stageAt).toBe(at(0))
    expect(building.days.build).toBeNull()

    const waiting = featureCycle([started(0), started(1, 'KLN-2'), merged(2), merged(4, 'KLN-2')], {
      issues,
    })

    expect(waiting.stage).toBe(CycleStage.Wait)
    expect(waiting.stageAt).toBe(at(4))
    expect(waiting.days.build).toBe(4)
  })

  it('gives the stage and its start at each point of the cycle', () => {
    const stageAfter = (count: number) => featureCycle(clean.slice(0, count))

    expect(featureCycle([]).stage).toBe(CycleStage.Planned)
    expect(featureCycle([]).stageAt).toBeNull()
    expect(stageAfter(1).stage).toBe(CycleStage.Build)
    expect(stageAfter(3).stage).toBe(CycleStage.Wait)
    expect(stageAfter(4).stage).toBe(CycleStage.Rollout)
    expect(stageAfter(4).stageAt).toBe(at(4))
    expect(stageAfter(6).stage).toBe(CycleStage.Bake)
    expect(stageAfter(6).stageAt).toBe(at(6))
    expect(stageAfter(7).stage).toBe(CycleStage.Live)
  })

  it('keeps a feature Live after a halt, a fall of the exposure and a second Live', () => {
    const live = [started(0), merged(1), step(2, 1), completed(3)]
    const cycle = featureCycle([...live, step(4, 0.5), halted(5), step(6, 1), completed(7)])

    expect(cycle).toMatchObject({ stage: CycleStage.Live, fullAt: at(2), liveAt: at(3) })
    expect(cycle.signals).toEqual({ steps: 2, halts: 1, kills: 0, fixes: 0, restore: [1] })
  })

  it('takes the time of Live as the full time when no step reached 100%', () => {
    const cycle = featureCycle([started(0), merged(1), completed(3)])

    expect(cycle).toMatchObject({ stage: CycleStage.Live, firstStepAt: null, fullAt: at(3) })
    expect(cycle.days).toEqual({ build: 1, wait: 2, rollout: 0, bake: 0, cleanup: null })
  })

  it('reads a step with no exposure as 0, and a merge with no issue as a merge', () => {
    const cycle = featureCycle([
      { kind: CycleEventKind.Merged, at: at(1) },
      { kind: CycleEventKind.Step, at: at(2) },
    ])

    expect(cycle).toMatchObject({ stage: CycleStage.Wait, startedAt: at(1), firstStepAt: null })
    expect(cycle.signals.steps).toBe(0)
  })

  it('goes back to Rollout when the exposure falls under 100%, and counts no step for a fall', () => {
    const cycle = featureCycle([started(0), merged(1), step(2, 1), step(3, 0.5)])

    expect(cycle).toMatchObject({ stage: CycleStage.Rollout, stageAt: at(2), fullAt: null })
    expect(cycle.signals.steps).toBe(1)
  })

  it('gives the first time of each start, review and removal', () => {
    const cycle = featureCycle([
      review(1),
      started(2),
      review(3),
      merged(4),
      removed(5),
      removed(6),
    ])

    expect(cycle).toMatchObject({
      stage: CycleStage.Removed,
      startedAt: at(1),
      reviewAt: at(1),
      removedAt: at(5),
    })
    expect(cycle.days).toEqual({ build: 3, wait: null, rollout: null, bake: null, cleanup: null })
  })

  it('reads the events in order of time, whatever the order of the list', () => {
    expect(featureCycle([...clean].reverse())).toEqual(featureCycle(clean))
  })
})

describe('the delivery metrics of a team (FR-36)', () => {
  it('gives the Live features each week, the ship time, the halt rate and the time to restore', () => {
    const withHalt = featureCycle([
      started(0),
      merged(3),
      step(4, 0.25),
      halted(5),
      step(7, 0.25),
      step(8, 1),
      completed(9),
    ])
    const rolling = featureCycle([started(0), merged(2), step(3, 0.05)])
    const metrics = deliveryMetrics([featureCycle(clean), withHalt, rolling], 2)

    expect(metrics.live).toBe(2)
    expect(metrics.perWeek).toBe(1)
    expect(metrics.ship).toEqual({ p10: 4, p50: 6, p90: 6 })
    expect(metrics.haltRate).toBeCloseTo(1 / 3, 12)
    expect(metrics.restore).toEqual({ p10: 2, p50: 2, p90: 2 })
  })

  it('gives no percentiles with no Live feature', () => {
    const metrics = deliveryMetrics([featureCycle([started(0)])], 1)

    expect(metrics).toEqual({ live: 0, perWeek: 0, ship: null, haltRate: 0, restore: null })
  })
})
