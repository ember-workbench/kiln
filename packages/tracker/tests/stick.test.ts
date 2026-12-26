import { describe, expect, it } from 'vitest'
import {
  PlaceMode,
  StateCategory,
  TEAM_DEFAULT_ESTIMATE,
  bandOf,
  loopOf,
  mainTeamOf,
  nextBarOf,
  planItems,
  planEndsText,
  reasonsOf,
  simulate,
  simulateStick,
  statsOf,
  stickOf,
  type StickItem,
} from '@kiln/tracker'

/** A small plan: one item of each kind of the stick (Kiln Tracker FR-4, FR-5 and FR-7). */
function items(): StickItem[] {
  return [
    {
      id: 'WI-1',
      title: 'The registry',
      team: 'Render',
      state: 'done',
      estimate: { min: 3, median: 5, max: 8 },
      blockers: [],
    },
    {
      id: 'WI-2',
      title: 'The args',
      team: 'Render',
      state: 'review',
      estimate: { min: 2, median: 3, max: 5 },
      blockers: ['WI-1'],
    },
    {
      id: 'WI-3',
      title: 'The blocks',
      team: 'UI',
      state: 'todo',
      estimate: { min: 3, median: 5, max: 13 },
      blockers: ['WI-1'],
    },
    {
      id: 'WI-4',
      title: 'The guide',
      team: 'Docs',
      state: null,
      estimate: null,
      blockers: ['WI-2', 'WI-3'],
    },
    {
      id: 'WI-5',
      title: 'The charts',
      team: 'UI',
      state: 'started',
      estimate: { min: null, median: 2, max: null },
      blockers: [],
    },
  ]
}

const blockers = { mode: PlaceMode.Blockers }

describe('the story stick of a plan (Kiln Tracker FR-7)', () => {
  it('gives an item with no estimate the default of 0.5, 1 and 3 days (D5)', () => {
    expect(TEAM_DEFAULT_ESTIMATE).toEqual({ min: 0.5, median: 1, max: 3 })
  })

  it('gives the engine the state, the estimate and the blockers of each item', () => {
    const plan = planItems(items())

    expect(plan.map(item => item.state)).toEqual([
      StateCategory.Done,
      StateCategory.Review,
      StateCategory.Todo,
      StateCategory.Todo,
      StateCategory.Started,
    ])
    // A card with no range has its median for the minimum and the maximum: it draws no spread.
    expect(plan[4]!.estimate).toEqual({ min: 2, median: 2, max: 2 })
    expect(plan[3]!.estimate).toBeNull()
    expect(plan[3]!.blockers).toEqual(['WI-2', 'WI-3'])
  })

  it('reads an unknown state as To do, and an item with no team in the team Plan', () => {
    const [item] = planItems([{ ...items()[2]!, state: 'blocked', team: null }])

    expect(item!.state).toBe(StateCategory.Todo)
    expect(item!.team).toBe('Plan')
  })

  it('places each bar by blockers, in rows by team, and in order of start in a team', () => {
    const stick = stickOf(items(), blockers)

    expect(stick.span).toBe(11)
    expect(stick.bars.map(bar => [bar.id, bar.group, bar.start, bar.end])).toEqual([
      ['WI-1', 'Render', 0, 5],
      ['WI-2', 'Render', 5, 8],
      ['WI-5', 'UI', 0, 2],
      ['WI-3', 'UI', 5, 10],
      ['WI-4', 'Docs', 10, 11],
    ])
  })

  it('draws the range of an open item from start + minimum to start + maximum (FR-5)', () => {
    const stick = stickOf(items(), blockers)
    const range = (id: string) => stick.bars.find(bar => bar.id === id)!.range

    expect(range('WI-3')).toEqual({ from: 8, to: 18 })
    expect(range('WI-2')).toEqual({ from: 7, to: 10 })
    // The team default: 0.5, 1 and 3 days.
    expect(range('WI-4')).toEqual({ from: 10.5, to: 13 })
    // Done work has no range, and a card with no range has none.
    expect(range('WI-1')).toBeNull()
    expect(range('WI-5')).toBeNull()
  })

  it('gives each bar its tone, its links, and the critical chain', () => {
    const stick = stickOf(items(), blockers)
    const bar = (id: string) => stick.bars.find(b => b.id === id)!

    expect(stick.bars.map(b => [b.id, b.tone])).toEqual([
      ['WI-1', 'done'],
      ['WI-2', 'review'],
      ['WI-5', 'started'],
      ['WI-3', 'todo'],
      ['WI-4', 'defaulted'],
    ])
    expect(bar('WI-4').after).toEqual(['WI-2', 'WI-3'])
    expect(bar('WI-2').after).toEqual(['WI-1'])
    expect(stick.bars.filter(b => b.critical).map(b => b.id)).toEqual(['WI-1', 'WI-3', 'WI-4'])
    expect(bar('WI-2').slack).toBe(2)
    expect(bar('WI-1').blocks).toEqual(['WI-2', 'WI-3'])
  })

  // Board Stick opens with WI-7 selected: the first bar to do whose blockers are done or in review.
  it('gives the next bar: the first to do whose blockers are done or in review', () => {
    expect(nextBarOf(stickOf(items(), blockers))).toBe('WI-3')
    const started = items().map(item => (item.id === 'WI-3' ? { ...item, state: 'started' } : item))
    expect(nextBarOf(stickOf(started, blockers))).toBeNull()
    expect(nextBarOf(stickOf(items(), { ...blockers, remaining: true }))).toBe('WI-3')
  })

  it('names each bar with its ID, and says its title, estimate, start and state', () => {
    const stick = stickOf(items(), blockers)
    const text = (id: string) => {
      const bar = stick.bars.find(b => b.id === id)!
      return `${bar.label}: ${bar.description}`
    }

    expect(text('WI-3')).toBe('WI-3: The blocks, 3, 5 and 13 days, starts at 5, To do')
    expect(text('WI-1')).toBe('WI-1: The registry, done at 5 days, starts at 0, Done')
    expect(text('WI-4')).toBe(
      'WI-4: The guide, no estimate: the team default of 1 days, starts at 10, To do',
    )
    expect(text('WI-5')).toBe('WI-5: The charts, 2 days with no range, starts at 0, Started')
  })

  it('counts the work, the work done and left, and the items with no estimate', () => {
    const stick = stickOf(items(), blockers)

    expect(stick.stats).toEqual({ work: 16, done: 5, left: 11, unestimated: 1, unplaced: 0 })
    expect(stick.estimated).toBe(true)
  })

  it('shows only what is left: done work has no bar, and no link goes from it', () => {
    const stick = stickOf(items(), { ...blockers, remaining: true })

    // On a tie of start, the lower number comes first.
    expect(stick.bars.map(bar => bar.id)).toEqual(['WI-2', 'WI-3', 'WI-5', 'WI-4'])
    expect(stick.bars[0]).toMatchObject({ id: 'WI-2', start: 0, end: 3, after: [] })
    expect(stick.span).toBe(6)
  })

  it('puts the bars in rows by lane in the lane mode, with more lanes for a team', () => {
    const stick = stickOf(items(), { mode: PlaceMode.Lanes, lanes: { UI: 2 } })

    expect(stick.lanes).toEqual(['Render', 'UI · lane 1', 'UI · lane 2', 'Docs'])
    expect(stick.bars.map(bar => [bar.id, bar.group])).toEqual([
      ['WI-1', 'Render'],
      ['WI-2', 'Render'],
      ['WI-5', 'UI · lane 1'],
      ['WI-3', 'UI · lane 2'],
      ['WI-4', 'Docs'],
    ])
    expect(stick.bars.every(bar => bar.slack === null)).toBe(true)
  })

  it('does not place a loop of blockers, and names it', () => {
    const loop = items()
    loop[0] = { ...loop[0]!, blockers: ['WI-4'] }

    const stick = stickOf(loop, blockers)

    expect(stick.unplaced).toEqual(['WI-1', 'WI-2', 'WI-3', 'WI-4'])
    expect(stick.loop).toEqual(['WI-1', 'WI-4', 'WI-2', 'WI-1'])
    expect(stick.bars.map(bar => bar.id)).toEqual(['WI-5'])
    expect(stick.stats.unplaced).toBe(4)
  })

  it('says that a plan of links.json version 1 has no estimates', () => {
    const plan = items().map(item => ({ ...item, estimate: null, team: null, state: null }))

    expect(stickOf(plan, blockers).estimated).toBe(false)
  })
})

describe('the band of the stick: where the plan ends (FR-6)', () => {
  it('shows the span of the medians first, while the simulation runs', () => {
    expect(bandOf(stickOf(items(), blockers), null)).toEqual({
      label: 'The plan ends',
      note: 'The range comes next',
      from: 11,
      to: 11,
      marks: [{ at: 11, label: '', shape: 'diamond' }],
    })
  })

  it('shows the 10th, 50th and 90th percentile, and the span of the medians', () => {
    const band = bandOf(stickOf(items(), blockers), {
      p10: 13.2,
      p50: 15.6,
      p90: 21.3,
      share: {},
      bins: [],
    })

    expect(band).toEqual({
      label: 'The plan ends',
      note: '2,000 runs of the ranges',
      from: 13.2,
      to: 21.3,
      marks: [
        { at: 13.2, label: 'min 13', shape: 'line' },
        { at: 15.6, label: 'median 16', shape: 'line' },
        { at: 21.3, label: 'max 21', shape: 'line' },
        { at: 11, label: '', shape: 'diamond' },
      ],
    })
  })
})

describe('the band, drawn to a tenth of a day', () => {
  it('rounds the range of the simulation to 0.1 day', () => {
    const band = bandOf(stickOf(items(), blockers), {
      p10: 30.277026068809484,
      p50: 37.668153511982396,
      p90: 52.62719135320417,
      share: {},
      bins: [],
    })

    expect([band.from, band.to]).toEqual([30.3, 52.6])
    expect(band.marks.map(mark => [mark.at, mark.label])).toEqual([
      [30.3, 'min 30'],
      [37.7, 'median 38'],
      [52.6, 'max 53'],
      [11, ''],
    ])
  })
})

describe('the simulation of the stick (FR-6, NFR-1)', () => {
  it('gives the range of the engine for the same plan and options', () => {
    const request = { items: items(), mode: 'lanes', lanes: { UI: 2 }, remaining: false }

    expect(simulateStick(request)).toEqual(
      simulate(planItems(items()), {
        mode: PlaceMode.Lanes,
        lanes: { UI: 2 },
        remaining: false,
        defaultEstimate: TEAM_DEFAULT_ESTIMATE,
      }),
    )
  })

  it('takes plain data, so a Web Worker can run it', () => {
    const request = JSON.parse(
      JSON.stringify({ items: items(), mode: 'blockers', lanes: {}, remaining: true }),
    )

    expect(simulateStick(request).p50).toBeGreaterThan(0)
  })
})

describe('the reasons of a bar: the panel of a selected bar', () => {
  it('gives the estimates, why the bar starts there, its slack and its share', () => {
    const stick = stickOf(items(), blockers)

    expect(reasonsOf(stick, 'WI-3', { 'WI-3': 0.62 })).toEqual({
      id: 'WI-3',
      name: 'The blocks',
      title: 'WI-3 The blocks',
      place: 'UI · To do',
      lane: 'UI',
      state: 'To do',
      lines: [
        'With the median it ends at 10, and with the range between 8 and 18.',
        'It starts at 5 days, after WI-1 (The registry).',
        'Slack 0 days with the medians. It sets the span in 62% of the runs.',
      ],
      blockedBy: ['WI-1'],
      blocks: ['WI-4'],
    })
  })

  it('says why a bar in a lane waits, and when the range is not there yet', () => {
    // WI-3 has no blocker here, so WI-5 and WI-3 are ready at 0 in the one lane of UI.
    const plan = items()
    plan[2] = { ...plan[2]!, blockers: [] }
    const stick = stickOf(plan, { mode: PlaceMode.Lanes, lanes: {} })

    expect(reasonsOf(stick, 'WI-3', null)!.lines.slice(1)).toEqual([
      'It starts at 2 days, because the lane UI does WI-5 until 2.',
      'It is not in the chain that sets the span. The share of the runs comes when the range is ready.',
    ])
  })

  it('gives the words of an item with no estimate, of done work and of a free start', () => {
    const stick = stickOf(items(), blockers)

    expect(reasonsOf(stick, 'WI-4', {})!.lines[0]).toBe(
      'No estimate. The stick uses the team default: minimum 0.5, median 1, maximum 3 days.',
    )
    expect(reasonsOf(stick, 'WI-1', {})!.lines.slice(0, 2)).toEqual([
      'Done at 5 days.',
      'It starts at 0: it has no blocker.',
    ])
  })

  it('gives nothing for an item that is not in the plan, or that has no bar', () => {
    const stick = stickOf(items(), { mode: PlaceMode.Blockers, remaining: true })

    expect(reasonsOf(stick, 'WI-99', null)).toBeNull()
    expect(reasonsOf(stick, 'WI-1', null)).toBeNull()
  })

  it('gives the words of an item with no range, and of blockers that are done', () => {
    const stick = stickOf(items(), { mode: PlaceMode.Blockers, remaining: true })
    const reasons = (id: string) => reasonsOf(stick, id, {})!

    expect(reasons('WI-5').lines[0]).toMatch(/^Median 2 days, with no range\. With the median/)
    expect(reasons('WI-3').lines[1]).toBe('It starts at 0: its blockers are done.')
    expect(reasons('WI-3').lines[2]).toContain('It sets the span in 0% of the runs.')
  })

  it('says in the lane mode if a bar is in the chain that sets the span', () => {
    const stick = stickOf(items(), { mode: PlaceMode.Lanes })
    const chainOf = (critical: boolean) =>
      reasonsOf(stick, stick.bars.find(bar => bar.critical === critical)!.id, null)!.lines[2]

    expect(chainOf(true)).toMatch(/^It is in the chain that sets the span\./)
    expect(chainOf(false)).toMatch(/^It is not in the chain that sets the span\./)
  })

  it('says that an item in a loop has no place', () => {
    const loop = items()
    loop[0] = { ...loop[0]!, blockers: ['WI-4'] }

    expect(reasonsOf(stickOf(loop, blockers), 'WI-2', null)).toEqual({
      id: 'WI-2',
      name: 'The args',
      title: 'WI-2 The args',
      place: 'Render · In review',
      lane: 'Render',
      state: 'In review',
      lines: ['This item is in a loop of blockers, so the stick does not place it.'],
      blockedBy: ['WI-1'],
      blocks: ['WI-4'],
    })
  })
})

describe('the words of the stick: the card of the plan end', () => {
  it('gives the range of the span, its median and the runs', () => {
    expect(planEndsText({ p10: 29.6, p50: 38.2, p90: 52.7, share: {}, bins: [] })).toBe(
      'Between 30 and 53 days, median 38, in 2,000 runs of the ranges.',
    )
    expect(planEndsText(null)).toBe('The range comes next.')
  })
})

describe('the words of the stick: the stats line and the loop', () => {
  it('gives the span, the medians alone, the work, and the items with no estimate', () => {
    const stick = stickOf(items(), blockers)

    expect(statsOf(stick, { p10: 13.2, p50: 15.6, p90: 21.3, share: {}, bins: [] })).toEqual([
      'Span 13 to 21 days, median 16',
      'The medians alone 11 days',
      'Work 16 days · done 5 · left 11',
      'No estimate 1',
    ])
  })

  it('says that the range comes next while the simulation runs, and counts the items not placed', () => {
    const loop = items()
    loop[0] = { ...loop[0]!, blockers: ['WI-4'] }

    expect(statsOf(stickOf(loop, blockers), null)).toEqual([
      'Span: the range comes next',
      'The medians alone 2 days',
      'Work 16 days · done 5 · left 11',
      'No estimate 1',
      'Not placed 4',
    ])
  })

  it('names the items of a loop, and the loop', () => {
    const loop = items()
    loop[0] = { ...loop[0]!, blockers: ['WI-4'] }

    expect(loopOf(stickOf(loop, blockers))).toEqual({
      title: 'Not placed: WI-1, WI-2, WI-3 and WI-4.',
      text: 'They block each other in a loop: WI-1 → WI-4 → WI-2 → WI-1. Remove one blocker to place them.',
    })
    expect(loopOf(stickOf(items(), blockers))).toBeNull()
  })

  it('gives the lanes to the team with the most open items, the first one on a tie', () => {
    // Render has WI-2 open, UI has WI-3 and WI-5 open: UI.
    expect(mainTeamOf(items())).toBe('UI')
    // One open item each: Render comes first, by the number of its first item.
    expect(mainTeamOf(items().slice(0, 3))).toBe('Render')
    expect(mainTeamOf([])).toBeNull()
  })
})
