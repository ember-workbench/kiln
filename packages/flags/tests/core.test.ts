import { describe, expect, it } from 'vitest'
import { CycleEventKind, CycleStage, featureCycle, type CycleEvent } from '@kiln/tracker'
import {
  FlagSourceKind,
  FlagSourceLevel,
  SnapshotHistory,
  benchdogSource,
  deploymentSource,
  haltCoverage,
  withBake,
} from '@kiln/flags'

/** The one item of a list, or a throw. */
const only = <T>(list: readonly T[]): T => {
  if (list.length !== 1) throw new Error(`Expected 1 item, got ${list.length}`)
  return list[0] as T
}

const HOUR = 3_600_000
const DAY = 24 * HOUR
const T0 = Date.UTC(2026, 11, 1)
const at = (day: number) => T0 + day * DAY

const kinds = (events: readonly CycleEvent[]) =>
  events.map(event => [event.kind.value, (event.at - T0) / DAY, event.exposure])

describe('FlagSourceKind', () => {
  it('gives the level and the halts of each source', () => {
    expect(FlagSourceKind.Benchdog.level).toBe(FlagSourceLevel.Control)
    expect(FlagSourceKind.Benchdog.halts).toBe(true)
    expect(FlagSourceKind.Waffle.level).toBe(FlagSourceLevel.ReadOnly)
    expect(FlagSourceKind.Waffle.halts).toBe(false)
    expect(FlagSourceKind.Waffle.word).toBe('Waffle')
    expect(FlagSourceKind.Deployments.level).toBe(FlagSourceLevel.Deployments)
  })
})

describe('SnapshotHistory', () => {
  it('makes steps, a kill and a removal from the changes between snapshots', () => {
    const history = new SnapshotHistory(FlagSourceKind.Waffle)
    history.record(at(0), new Map([['checkout.v2', 0]]))
    history.record(at(1), new Map([['checkout.v2', 0.05]]))
    history.record(at(2), new Map([['checkout.v2', 0.05]]))
    history.record(at(3), new Map([['checkout.v2', 0.5]]))
    history.record(at(4), new Map([['checkout.v2', 0]]))
    history.record(at(5), new Map())
    const flag = only(history.histories())
    expect(flag.key).toBe('checkout.v2')
    expect(flag.fromStart).toBe(false)
    expect(kinds(flag.events)).toEqual([
      ['step', 1, 0.05],
      ['step', 3, 0.5],
      ['killed', 4, 0],
      ['removed', 5, undefined],
    ])
  })

  it('gives a flag of the first snapshot a step at that time, so the cycle can start', () => {
    const history = new SnapshotHistory(FlagSourceKind.Waffle)
    history.record(at(0), new Map([['search.fast', 0.25]]))
    expect(kinds(only(history.histories()).events)).toEqual([['step', 0, 0.25]])
  })

  it('keeps its state as plain data, so a store can save it and load it again', () => {
    const history = new SnapshotHistory(FlagSourceKind.Waffle)
    history.record(at(0), new Map([['a', 0.1]]))
    const copy = SnapshotHistory.fromJSON(JSON.parse(JSON.stringify(history.toJSON())))
    copy.record(at(1), new Map([['a', 1]]))
    expect(kinds(only(copy.histories()).events)).toEqual([
      ['step', 0, 0.1],
      ['step', 1, 1],
    ])
  })
})

describe('withBake', () => {
  const step = (day: number, exposure: number): CycleEvent => ({
    kind: CycleEventKind.Step,
    at: at(day),
    exposure,
  })

  it('adds Completed 24 hours after the flag reached 100%', () => {
    const events = withBake([step(0, 0.5), step(2, 1)], { now: at(10) })
    expect(kinds(events).at(-1)).toEqual(['completed', 3, undefined])
    expect(featureCycle(events).stage).toBe(CycleStage.Live)
  })

  it('adds nothing while the 24 hours are not over', () => {
    expect(withBake([step(0, 1)], { now: at(0) + 23 * HOUR })).toHaveLength(1)
  })

  it('starts the bake again after a fall under 100%', () => {
    const events = withBake([step(0, 1), step(0.5, 0.5), step(1, 1)], { now: at(10) })
    expect(kinds(events).at(-1)).toEqual(['completed', 2, undefined])
  })

  it('keeps the Completed of a source that writes its own', () => {
    const own: CycleEvent = { kind: CycleEventKind.Completed, at: at(5) }
    expect(withBake([step(0, 1), own], { now: at(10) })).toEqual([step(0, 1), own])
  })
})

describe('deploymentSource', () => {
  it('makes the first good production deployment after the merge the Live time', async () => {
    const source = deploymentSource({
      deployments: async () => [
        { sha: 'a1', environment: 'preview', state: 'success', at: at(1) },
        { sha: 'b2', environment: 'production', state: 'failure', at: at(2) },
        { sha: 'c3', environment: 'production', state: 'success', at: at(3) },
        { sha: 'd4', environment: 'production', state: 'success', at: at(6) },
      ],
      features: async () => [{ key: 'HAR-62', mergedAt: at(1.5) }],
    })
    expect(source.kind).toBe(FlagSourceKind.Deployments)
    const feature = only(await source.histories())
    expect(feature.key).toBe('HAR-62')
    expect(kinds(feature.events)).toEqual([
      ['step', 3, 1],
      ['completed', 3, undefined],
    ])
  })

  it('gives no events while no deployment came after the merge', async () => {
    const source = deploymentSource({
      deployments: async () => [],
      features: async () => [{ key: 'HAR-63', mergedAt: at(1) }],
    })
    expect(only(await source.histories()).events).toEqual([])
  })
})

describe('benchdogSource', () => {
  it('reads the audit log of each flag in production', async () => {
    const source = benchdogSource({
      audit: async () => [
        {
          action: 'flag.create',
          at: new Date(at(0)).toISOString(),
          environment: 'production',
          flag: 'driver.playwright',
          before: null,
          after: { enabled: true, gates: { percentageOfActors: 5 } },
        },
        {
          action: 'rollout.halted',
          at: new Date(at(1)).toISOString(),
          environment: 'production',
          flag: 'driver.playwright',
          after: { enabled: true, gates: { percentageOfActors: 0 } },
        },
        {
          action: 'flag.update',
          at: new Date(at(1)).toISOString(),
          environment: 'staging',
          flag: 'driver.playwright',
          after: { enabled: true, gates: { boolean: true } },
        },
      ],
    })
    const flag = only(await source.histories())
    expect(flag).toMatchObject({ key: 'driver.playwright', fromStart: true })
    expect(kinds(flag.events)).toEqual([
      ['step', 0, 0.05],
      ['halted', 1, 0],
    ])
  })
})

describe('haltCoverage', () => {
  it('counts the features whose source reports halts', () => {
    const coverage = haltCoverage([
      { key: 'a', source: FlagSourceKind.Benchdog, fromStart: true, events: [] },
      { key: 'b', source: FlagSourceKind.Waffle, fromStart: false, events: [] },
      { key: 'c', source: FlagSourceKind.Benchdog, fromStart: true, events: [] },
    ])
    expect(coverage).toEqual({ features: 3, withHalts: 2 })
  })
})
