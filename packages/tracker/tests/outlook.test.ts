import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RUNS,
  PlaceMode,
  blockerChoices,
  chancesOf,
  nearestOnScale,
  withMedian,
  endBins,
  forecast,
  outlookOf,
  planItems,
  simulateStick,
  teamHistory,
  type LiveRecord,
  type StickItem,
} from '@kiln/tracker'

const DAY = 86_400_000

/** The plan of the Plan board: HAR-60 to HAR-64, with the blockers of the design data set. */
const ITEMS: StickItem[] = [
  {
    id: 'HAR-60',
    title: 'The runner',
    team: 'HAR',
    state: 'review',
    estimate: { min: 2, median: 3, max: 5 },
    blockers: [],
  },
  {
    id: 'HAR-61',
    title: 'The driver interface',
    team: 'HAR',
    state: 'review',
    estimate: { min: 3, median: 5, max: 8 },
    blockers: ['HAR-60'],
  },
  {
    id: 'HAR-62',
    title: 'The Playwright driver',
    team: 'HAR',
    state: 'review',
    estimate: { min: 3, median: 5, max: 13 },
    blockers: ['HAR-61'],
  },
  {
    id: 'HAR-63',
    title: 'The fixtures',
    team: 'HAR',
    state: 'started',
    estimate: { min: 2, median: 3, max: 8 },
    blockers: ['HAR-62'],
  },
  {
    id: 'HAR-64',
    title: 'The guide',
    team: 'HAR',
    state: 'todo',
    estimate: { min: 1, median: 2, max: 5 },
    blockers: ['HAR-62'],
  },
]

/** 24 Live issues: a point builds in 1 day, review 1 day, ship 2 days. */
const RECORDS: LiveRecord[] = Array.from({ length: 24 }, (_, i) => {
  const startedAt = Date.UTC(2026, 9, 1) + i * DAY
  const mergedAt = startedAt + (2 + (i % 3)) * DAY
  return {
    estimate: { min: 1, median: 3, max: 5 },
    startedAt,
    reviewAt: mergedAt - DAY,
    mergedAt,
    liveAt: mergedAt + 2 * DAY,
  }
})

describe('chancesOf (the chance to land by a count of weeks)', () => {
  it('gives the share of the runs that end in each count of weeks, up to the 90th percentile', () => {
    const days = [3, 5, 6, 8, 9, 10, 12, 13, 15, 20].sort((a, b) => a - b)
    expect(chancesOf(days)).toEqual([
      { weeks: 1, share: 0.3 },
      { weeks: 2, share: 0.8 },
      { weeks: 3, share: 1 },
    ])
  })

  it('gives at least one week, and no chance with no run', () => {
    expect(chancesOf([1, 2])).toEqual([{ weeks: 1, share: 1 }])
    expect(chancesOf([])).toEqual([])
  })
})

describe('endBins (where the plan ends)', () => {
  it('puts each run in one of 16 bars of one width, from the lowest to the highest end', () => {
    const spans = [11, 12, 18, 18, 18, 29, 35]
    const bins = endBins(spans)
    expect(bins).toHaveLength(16)
    expect(bins[0]).toEqual({ from: 11, to: 12.5, runs: 2 })
    expect(bins.at(-1)).toEqual({ from: 33.5, to: 35, runs: 1 })
    expect(bins.reduce((sum, bin) => sum + bin.runs, 0)).toBe(spans.length)
  })

  it('goes from the 1st to the 99th percentile, and counts a run outside in the end bars', () => {
    const spans = [...Array.from({ length: 98 }, (_, i) => 10 + (i % 17)), 100, 200]
    const bins = endBins(spans.sort((a, b) => a - b))
    expect(bins[0]!.from).toBe(10)
    expect(bins.at(-1)!.to).toBe(100)
    expect(bins.at(-1)!.runs).toBeGreaterThanOrEqual(2)
    expect(bins.reduce((sum, bin) => sum + bin.runs, 0)).toBe(100)
  })

  it('gives one bar when each run ends at the same point', () => {
    expect(endBins([4, 4, 4])).toEqual([{ from: 4, to: 4, runs: 3 }])
  })
})

describe('forecast chances', () => {
  it('gives the chance to land by each count of weeks with the forecast', () => {
    const history = teamHistory(RECORDS)
    const result = forecast(planItems(ITEMS), history, {
      mode: PlaceMode.Blockers,
      defaultEstimate: { min: 2, median: 3, max: 8 },
    })
    if (!result.ready) throw new Error('not ready')
    expect(result.chances.length).toBeGreaterThan(0)
    expect(result.chances.at(-1)!.share).toBeGreaterThanOrEqual(0.9)
    const shares = result.chances.map(chance => chance.share)
    expect([...shares].sort((a, b) => a - b)).toEqual(shares)
  })
})

describe('outlookOf (the forecast panel of the story stick)', () => {
  const request = { items: ITEMS, mode: PlaceMode.Lanes.value, history: teamHistory(RECORDS) }

  it('gives the range of the stick, the bars of the plan end and the forecast of what is left', () => {
    const outlook = outlookOf(request)
    expect(outlook.range).toEqual(simulateStick(request))
    expect(outlook.ends.reduce((sum, bin) => sum + bin.runs, 0)).toBe(DEFAULT_RUNS)
    expect(outlook.ends[0]!.from).toBeLessThanOrEqual(outlook.range.p10)
    expect(outlook.ends.at(-1)!.to).toBeGreaterThanOrEqual(outlook.range.p90)
    expect(outlook.forecast.ready).toBe(true)
  })

  it('gives the same outlook for the same request (NFR-2)', () => {
    expect(outlookOf(request)).toEqual(outlookOf(request))
  })

  it('gives no forecast to a team with fewer than 20 Live issues', () => {
    const outlook = outlookOf({ ...request, history: teamHistory(RECORDS.slice(0, 5)) })
    expect(outlook.forecast).toEqual({ ready: false, live: 5, need: 20 })
  })
})

describe('the edits of the stick (FR-16)', () => {
  it('offers as a blocker each item that does not wait for the item, so no loop starts', () => {
    expect(blockerChoices(ITEMS, 'HAR-62')).toEqual([])
    expect(blockerChoices(ITEMS, 'HAR-64')).toEqual(['HAR-63'])
    expect(blockerChoices(ITEMS, 'HAR-60')).toEqual([])
    expect(blockerChoices(ITEMS.slice(3), 'HAR-63')).toEqual(['HAR-64'])
  })

  it('sets a median and moves the minimum or the maximum to keep the order', () => {
    expect(withMedian({ min: 2, median: 5, max: 8 }, 8)).toEqual({ min: 2, median: 8, max: 8 })
    expect(withMedian({ min: 3, median: 5, max: 13 }, 2)).toEqual({ min: 2, median: 2, max: 13 })
    expect(withMedian({ min: null, median: null, max: null }, 3)).toEqual({
      min: null,
      median: 3,
      max: null,
    })
  })

  it('puts a dragged length on the nearest number of the scale', () => {
    expect(nearestOnScale([1, 2, 3, 5, 8, 13], 7.1)).toBe(8)
    expect(nearestOnScale([1, 2, 3, 5, 8, 13], 6.4)).toBe(5)
    expect(nearestOnScale([1, 2, 3, 5, 8, 13], -4)).toBe(1)
  })
})
