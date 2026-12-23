import { describe, expect, it } from 'vitest'
import {
  DurationUnit,
  FORECAST_MIN_LIVE,
  PlaceMode,
  RANGE_TARGET,
  StateCategory,
  liveTimes,
  chanceWithin,
  describeDuration,
  forecast,
  rangeCheck,
  sayDuration,
  sayRangeCheck,
  spanDriver,
  teamHistory,
  type LiveRecord,
  type PlanItem,
  type ScheduleOptions,
  type TeamHistory,
} from '@kiln/tracker'
import { defaultEstimate, itemsOf, vectors, type VectorCase } from './vectors.ts'

const DAY = 86_400_000
const history: TeamHistory = vectors.history

const optionsOf = (vector: VectorCase): ScheduleOptions => ({
  mode: PlaceMode.valueFor(vector.options.mode) as PlaceMode,
  lanes: 'lanes' in vector.options ? vector.options.lanes : undefined,
  defaultEstimate,
})

/** A Live issue that took `build` days to merge, `review` days in review and `ship` days to Live. */
const record = (median: number, build: number, review = 1, ship = 2, min = 1, max = 20) => {
  const startedAt = Date.UTC(2026, 11, 1)
  const mergedAt = startedAt + build * DAY
  return {
    estimate: { min, median, max },
    startedAt,
    reviewAt: mergedAt - review * DAY,
    mergedAt,
    liveAt: mergedAt + ship * DAY,
  } satisfies LiveRecord
}

describe('the delivery forecast (Kiln Tracker FR-24)', () => {
  for (const vector of vectors.cases) {
    it(`gives the days of the vector "${vector.name}"`, () => {
      const result = forecast(itemsOf(vector.change), history, optionsOf(vector))

      expect(result.ready).toBe(true)
      if (!result.ready) return
      expect(result.days.p10).toBeCloseTo(vector.forecastDays.p10, 9)
      expect(result.days.p50).toBeCloseTo(vector.forecastDays.p50, 9)
      expect(result.days.p90).toBeCloseTo(vector.forecastDays.p90, 9)
    })
  }

  it('says "lands in 1 to 4 weeks, most likely 2" for a team with 50 Live issues', () => {
    const result = forecast(itemsOf(), history, { mode: PlaceMode.Blockers, defaultEstimate })

    expect(result.ready && sayDuration(describeDuration(result.days))).toBe(
      'lands in 1 to 4 weeks, most likely 2',
    )
  })

  it('draws the estimate in days times the bias, and the review time for an item in review', () => {
    const item = (state: StateCategory): PlanItem => ({
      id: 'A',
      team: 'HAR',
      state,
      estimate: { min: 2, median: 2, max: 2 },
      blockers: [],
    })
    const fixed: TeamHistory = {
      live: 20,
      bias: { min: 1.5, median: 1.5, max: 1.5 },
      review: { min: 0.5, median: 0.5, max: 0.5 },
    }
    const options = { mode: PlaceMode.Blockers, defaultEstimate }

    const todo = forecast([item(StateCategory.Todo)], fixed, options)
    const review = forecast([item(StateCategory.Review)], fixed, options)

    expect(todo.ready && todo.days).toEqual({ p10: 3, p50: 3, p90: 3 })
    expect(review.ready && review.days).toEqual({ p10: 0.5, p50: 0.5, p90: 0.5 })
  })

  it('gives no forecast to a team with fewer than 20 Live issues', () => {
    const result = forecast(
      itemsOf(),
      { ...history, live: 6 },
      {
        mode: PlaceMode.Blockers,
        defaultEstimate,
      },
    )

    expect(FORECAST_MIN_LIVE).toBe(20)
    expect(result).toEqual({ ready: false, live: 6, need: 20 })
  })

  it('shows a short forecast in days, and a long one in weeks', () => {
    expect(describeDuration({ p10: 0.4, p50: 3.4, p90: 9.6 })).toEqual({
      min: 1,
      median: 3,
      max: 10,
      unit: DurationUnit.Days,
    })
    expect(describeDuration({ p10: 23.76, p50: 34.5, p90: 51.15 })).toEqual({
      min: 3.5,
      median: 5,
      max: 7.5,
      unit: DurationUnit.Weeks,
    })
    expect(sayDuration(describeDuration({ p10: 2, p50: 3, p90: 9 }))).toBe(
      'lands in 2 to 9 days, most likely 3',
    )
  })
})

describe('the history of a team (Kiln Tracker FR-24 and FR-25)', () => {
  it('gives the bias (the days to Live over the likely days) and the review time', () => {
    // Likely 2 days. Each issue takes (index + 1) days to merge and 1 more day to Live.
    const records = Array.from({ length: 10 }, (_, index) => record(2, index + 1, index + 1, 1))

    expect(teamHistory(records)).toEqual({
      live: 10,
      bias: { min: 1.5, median: 3.5, max: 5.5 },
      review: { min: 2, median: 6, max: 10 },
    })
  })

  it('gives a bias of 1 to a team that lands each issue on its likely time', () => {
    const records = Array.from({ length: 5 }, () => record(3, 2, 1, 1))
    expect(teamHistory(records).bias).toEqual({ min: 1, median: 1, max: 1 })
  })

  it('reads an issue with no review as no review time', () => {
    const records = [{ ...record(1, 3), reviewAt: null }, record(1, 3, 2)]
    expect(teamHistory(records).review).toEqual({ min: 2, median: 2, max: 2 })
  })

  it('gives a team with no Live issue an empty history', () => {
    expect(teamHistory([])).toEqual({
      live: 0,
      bias: { min: 0, median: 0, max: 0 },
      review: { min: 0, median: 0, max: 0 },
    })
  })
})

describe('the check of the ranges (Kiln Tracker FR-25)', () => {
  it('gives 74% for 37 of 50 Live issues inside their range, against the target of 80%', () => {
    // A range of 3 to 8 days. Each issue is Live 1 day after its merge.
    const inside = Array.from({ length: 37 }, () => record(5, 4, 1, 1, 3, 8))
    const outside = Array.from({ length: 13 }, (_, index) =>
      record(5, index % 2 === 0 ? 1 : 12, 1, 1, 3, 8),
    )

    const check = rangeCheck([...inside, ...outside])

    expect(check).toMatchObject({ count: 50, inside: 37, rate: 0.74 })
    expect(RANGE_TARGET).toBe(0.8)
    expect(check.width).toBeCloseTo(8 / 3, 9)
    expect(check.sizes).toEqual([{ median: 5, count: 50, inside: 37, rate: 0.74 }])
  })

  it('checks each size apart', () => {
    const check = rangeCheck([record(2, 1, 1, 1, 1, 3), record(5, 20, 1, 1, 3, 8)])

    expect(check.sizes).toEqual([
      { median: 2, count: 1, inside: 1, rate: 1 },
      { median: 5, count: 1, inside: 0, rate: 0 },
    ])
  })

  it('gives the days to Live of the issues of one likely time, for the hint of the form', () => {
    // Ship time 2 days: the days to Live are 3 to 12.
    const records = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(build => record(5, build))

    expect(liveTimes([...records, record(3, 30)], 5)).toEqual({ p10: 4, p50: 8, p90: 12 })
    expect(liveTimes(records, 8)).toBeNull()
  })
})

describe('the chance to land and the words of the check (board Plan of the design canvas)', () => {
  it('gives the share of the runs of a forecast that land within a number of days', () => {
    const result = forecast(itemsOf(), history, { mode: PlaceMode.Blockers, defaultEstimate })

    expect(result.ready).toBe(true)
    if (!result.ready) return
    expect(result.spans).toHaveLength(2000)
    expect(chanceWithin(result.spans, result.days.p50)).toBeCloseTo(0.5, 2)
    expect(chanceWithin(result.spans, 0)).toBe(0)
    expect(chanceWithin(result.spans, 10_000)).toBe(1)
    expect(chanceWithin([], 7)).toBe(0)
  })

  it('says that the range hints get wider when fewer than 80% of the Live issues land inside', () => {
    expect(sayRangeCheck('HAR', { count: 28, inside: 22, rate: 22 / 28 })).toBe(
      '22 of 28 Live issues of HAR landed inside their range (79%). The target is 80%, so the range hints get wider.',
    )
    expect(sayRangeCheck('HAR', { count: 10, inside: 9, rate: 0.9 })).toBe(
      '9 of 10 Live issues of HAR landed inside their range (90%). The target is 80%, so the range hints stay.',
    )
  })

  it('names the open item that sets the span most often, and of two, the one with the widest range', () => {
    const items: PlanItem[] = [
      {
        id: 'WI-1',
        team: 'HAR',
        state: StateCategory.Done,
        estimate: { min: 2, median: 3, max: 5 },
        blockers: [],
      },
      {
        id: 'WI-2',
        team: 'HAR',
        state: StateCategory.Review,
        estimate: { min: 3, median: 5, max: 8 },
        blockers: ['WI-1'],
      },
      {
        id: 'WI-3',
        team: 'HAR',
        state: StateCategory.Review,
        estimate: { min: 3, median: 5, max: 13 },
        blockers: ['WI-2'],
      },
      { id: 'WI-4', team: 'HAR', state: StateCategory.Todo, estimate: null, blockers: ['WI-3'] },
    ]

    expect(spanDriver(items, { 'WI-1': 1, 'WI-2': 1, 'WI-3': 1, 'WI-4': 0.7 })).toEqual({
      id: 'WI-3',
      share: 1,
      min: 3,
      max: 13,
    })
    expect(spanDriver(items, { 'WI-1': 1 })).toBeNull()
  })
})
