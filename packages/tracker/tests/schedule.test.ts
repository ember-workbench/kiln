import { describe, expect, it } from 'vitest'
import {
  PlaceMode,
  StateCategory,
  WaitKind,
  compareIds,
  schedule,
  type PlanItem,
  type ScheduleOptions,
} from '@kiln/tracker'
import { defaultEstimate, itemsOf, vectors, type VectorCase } from './vectors.ts'

const optionsOf = (vector: VectorCase): ScheduleOptions => ({
  mode: PlaceMode.valueFor(vector.options.mode) as PlaceMode,
  lanes: 'lanes' in vector.options ? vector.options.lanes : undefined,
  remaining: 'remaining' in vector.options ? vector.options.remaining : false,
  defaultEstimate,
})

const item = (id: string, median: number, blockers: string[] = [], team = 'Kiln'): PlanItem => ({
  id,
  team,
  state: StateCategory.Todo,
  estimate: { min: median, median, max: median },
  blockers,
})

describe('the schedule engine (Kiln Tracker FR-4)', () => {
  for (const vector of vectors.cases) {
    it(`places each bar of the vector "${vector.name}"`, () => {
      const plan = schedule(itemsOf(vector.change), optionsOf(vector))

      expect(plan.span).toBe(vector.span)
      expect(plan.lanes).toEqual(vector.lanes)
      expect(
        plan.bars.map(bar => ({
          id: bar.id,
          start: bar.start,
          end: bar.end,
          lane: bar.lane,
          wait: { kind: bar.wait.kind.value, ...bar.wait.on },
          slack: bar.slack,
          critical: bar.critical,
          defaulted: bar.defaulted,
        })),
      ).toEqual(vector.bars)
    })
  }

  it('gives a span of 14 points by blockers, and no slack to WI-1, WI-4, WI-11 and WI-17', () => {
    const plan = schedule(itemsOf(), { mode: PlaceMode.Blockers, defaultEstimate })

    expect(plan.span).toBe(14)
    expect(plan.bars.filter(bar => bar.slack === 0).map(bar => bar.id)).toEqual([
      'WI-1',
      'WI-4',
      'WI-11',
      'WI-17',
    ])
  })

  it('places no item of a loop, and names the loop', () => {
    const plan = schedule(itemsOf(vectors.loop.change), {
      mode: PlaceMode.Blockers,
      defaultEstimate,
    })

    expect(plan.loop).toEqual(vectors.loop.loop)
    expect(plan.unplaced).toEqual(vectors.loop.unplaced)
    expect(plan.bars.map(bar => bar.id)).not.toContain('WI-9')
  })

  it('uses the team default for an item with no estimate, and marks the bar', () => {
    const plan = schedule([{ ...item('KLN-1', 5), estimate: null }], {
      mode: PlaceMode.Blockers,
      defaultEstimate: { min: 2, median: 3, max: 8 },
    })

    expect(plan.bars[0]).toMatchObject({ id: 'KLN-1', length: 3, defaulted: true })
  })

  it('says why a bar starts where it starts', () => {
    const items = [item('KLN-1', 3), item('KLN-2', 2), item('KLN-3', 1, ['KLN-1'])]
    const bar = (mode: PlaceMode, id: string) =>
      schedule(items, { mode, defaultEstimate }).bars.find(found => found.id === id)

    expect(bar(PlaceMode.Blockers, 'KLN-2')?.wait.kind).toBe(WaitKind.Free)
    expect(bar(PlaceMode.Blockers, 'KLN-3')).toMatchObject({
      start: 3,
      wait: { kind: WaitKind.After, on: { id: 'KLN-1' } },
    })
    // One Kiln lane: KLN-2 has the longer chain after it, so it goes before KLN-3.
    expect(bar(PlaceMode.Lanes, 'KLN-2')).toMatchObject({
      start: 3,
      wait: { kind: WaitKind.Lane, on: { id: 'KLN-1', lane: 'Kiln' } },
    })
    expect(bar(PlaceMode.Lanes, 'KLN-3')).toMatchObject({
      start: 5,
      wait: { kind: WaitKind.Lane, on: { id: 'KLN-2', lane: 'Kiln' } },
    })
  })

  it('ignores a blocker that is not in the plan, and drops a canceled item', () => {
    const plan = schedule(
      [item('KLN-1', 3, ['OPS-9']), { ...item('KLN-2', 5), state: StateCategory.Canceled }],
      { mode: PlaceMode.Blockers, defaultEstimate },
    )

    expect(plan.bars.map(bar => [bar.id, bar.start])).toEqual([['KLN-1', 0]])
    expect(plan.span).toBe(3)
  })

  it('gives done work no length in the view of what is left', () => {
    const done = { ...item('KLN-1', 3), state: StateCategory.Done }
    const plan = schedule([done, item('KLN-2', 2, ['KLN-1'])], {
      mode: PlaceMode.Blockers,
      defaultEstimate,
      remaining: true,
    })

    expect(plan.bars.map(bar => [bar.id, bar.start, bar.end])).toEqual([
      ['KLN-1', 0, 0],
      ['KLN-2', 0, 2],
    ])
    expect(plan.bars[0]?.critical).toBe(false)
  })

  it('sorts IDs by their number, and IDs with no number as text', () => {
    expect(['KLN-10', 'KLN-9', 'KLN-1'].sort(compareIds)).toEqual(['KLN-1', 'KLN-9', 'KLN-10'])
    expect(compareIds('a', 'b')).toBe(-1)
    expect(compareIds('b', 'a')).toBe(1)
    expect(compareIds('A-1', 'B-1')).toBe(-1)
    expect(compareIds('A-1', 'A-1')).toBe(0)
  })

  it('gives the lane that is free first to the ready item with the longest chain after it', () => {
    const plan = schedule([item('A-1', 1), item('A-2', 2), item('A-3', 4, ['A-1'])], {
      mode: PlaceMode.Lanes,
      lanes: { Kiln: 2 },
      teams: ['Kiln', 'Empty'],
      defaultEstimate,
    })

    expect(plan.lanes).toEqual(['Kiln · lane 1', 'Kiln · lane 2', 'Empty'])
    expect(plan.bars.map(bar => [bar.id, bar.start, bar.lane])).toEqual([
      ['A-1', 0, 'Kiln · lane 1'],
      ['A-2', 1, 'Kiln · lane 1'],
      ['A-3', 1, 'Kiln · lane 2'],
    ])
  })

  it('does not hold a lane with done work in the view of what is left', () => {
    const plan = schedule(
      [
        { ...item('A-1', 3, [], 'X'), state: StateCategory.Started },
        { ...item('A-2', 5, ['A-1'], 'Y'), state: StateCategory.Done },
        item('A-3', 1, [], 'Y'),
      ],
      { mode: PlaceMode.Lanes, defaultEstimate, remaining: true },
    )

    expect(plan.bars.map(bar => [bar.id, bar.start, bar.wait.kind.value])).toEqual([
      ['A-1', 0, 'free'],
      ['A-3', 0, 'free'],
      ['A-2', 3, 'after'],
    ])
  })

  it('names a loop that an item outside the loop leads to', () => {
    const plan = schedule(
      [item('A-1', 1, ['A-2']), item('A-2', 1, ['A-3']), item('A-3', 1, ['A-2'])],
      { mode: PlaceMode.Blockers, defaultEstimate },
    )

    expect(plan.unplaced).toEqual(['A-1', 'A-2', 'A-3'])
    expect(plan.loop).toEqual(['A-2', 'A-3', 'A-2'])
  })

  it('gives an empty plan a span of 0', () => {
    expect(schedule([], { mode: PlaceMode.Blockers, defaultEstimate }).span).toBe(0)
  })
})
