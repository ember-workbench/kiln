// The story stick of a plan (Kiln Tracker PRD FR-7): the work items of a PRD from links.json, as
// rows of LatticeTimeline. The schedule engine places the bars with the medians (FR-4), and the
// simulation gives the range of the span (FR-6). Pure functions on plain data, so a Web Worker
// can run the simulation (NFR-1). The words of the bars and of the panel are here, with tests.
import { PlaceMode, StateCategory, WaitKind } from './enums.ts'
import type { Estimate, EstimateInput } from './estimate.ts'
import { compareIds, schedule, type Bar, type PlanItem, type Wait } from './schedule.ts'
import { forecast, type Forecast, type TeamHistory } from './forecast.ts'
import { DEFAULT_RUNS, rangeOf, simulate, simulateRuns, type SpanRange } from './simulate.ts'

/** The estimate of an item with no estimate, in days, before a team has a history (D5). */
export const TEAM_DEFAULT_ESTIMATE: Estimate = Object.freeze({ min: 0.5, median: 1, max: 3 })

/** The team of an item of links.json version 1, which has no team. */
const NO_TEAM = 'Plan'

/** One work item of a plan, as links.json gives it (FR-7). Plain data. */
export interface StickItem {
  /** WI-n */
  id: string
  title: string
  /** Null in links.json version 1. */
  team: string | null
  /** The state category of the card, or null: To do. */
  state: string | null
  /** Null for a card with no estimate. A card with no range has no minimum and no maximum. */
  estimate: { min: number | null; median: number; max: number | null } | null
  blockers: readonly string[]
}

export interface StickOptions {
  mode: PlaceMode
  /** The lanes of each team in the lane mode. A team that is not in the list has 1 lane. */
  lanes?: Readonly<Record<string, number>> | undefined
  /** The view of what is left: finished work has no bar. */
  remaining?: boolean | undefined
}

/** One bar of the stick: an item of LatticeTimeline, with the facts of the panel. */
export interface StickBar {
  id: string
  start: number
  end: number
  /** The team in the blocker mode, the lane in the lane mode. */
  group: string
  /** The text on the bar: the ID. */
  label: string
  /** The accessible text after the label: the title, the estimate, the start and the state. */
  description: string
  range: { from: number; to: number } | null
  /** The blockers that have a bar. */
  after: string[]
  /** done, review, started, todo, or defaulted for an open item with no estimate. */
  tone: string
  critical: boolean
  title: string
  team: string
  lane: string | null
  state: StateCategory
  /** The estimate that the stick uses: the team default for an item with none. */
  estimate: Estimate
  defaulted: boolean
  /** True when the card has a minimum and a maximum. */
  ranged: boolean
  wait: Wait
  slack: number | null
  blockers: string[]
  /** The items that this item blocks. */
  blocks: string[]
}

export interface StickStats {
  /** The medians of each item, in days, with the team default for an item with none. */
  work: number
  done: number
  left: number
  unestimated: number
  unplaced: number
}

export interface Stick {
  mode: PlaceMode
  remaining: boolean
  /** The bars, in the order of the rows. */
  bars: StickBar[]
  span: number
  lanes: string[]
  loop: string[]
  unplaced: string[]
  /** False when no item has an estimate: a plan of links.json version 1. */
  estimated: boolean
  stats: StickStats
  /** The items, in the order of their numbers. */
  items: StickItem[]
}

/** The words of each state category. */
const STATE_WORDS: Record<string, string> = {
  triage: 'Triage',
  backlog: 'Backlog',
  todo: 'To do',
  started: 'Started',
  review: 'In review',
  done: 'Done',
  'in-release': 'In release',
  live: 'Live',
  canceled: 'Canceled',
}

const stateOf = (state: string | null): StateCategory =>
  (state === null ? undefined : StateCategory.valueFor(state)) ?? StateCategory.Todo

export const stateWord = (state: StateCategory): string => STATE_WORDS[state.value] ?? state.value

/** A number of days: whole above 10, else to the half day. */
const num = (value: number): string =>
  value >= 10 ? String(Math.round(value)) : String(Math.round(value * 2) / 2)

const tenth = (value: number) => Math.round(value * 10) / 10

/** A, B and C. */
const listOf = (ids: readonly string[]): string =>
  ids.length < 2 ? ids.join('') : `${ids.slice(0, -1).join(', ')} and ${ids.at(-1)}`

const byNumber = (items: readonly StickItem[]) => [...items].sort((a, b) => compareIds(a.id, b.id))

/** The teams in the order of the first item of each, by number. */
const teamsOf = (items: readonly StickItem[]) => [
  ...new Set(byNumber(items).map(item => item.team ?? NO_TEAM)),
]

/** The items of the engine (FR-4). A card with no range uses its median for all three numbers. */
export function planItems(items: readonly StickItem[]): PlanItem[] {
  return items.map(item => ({
    id: item.id,
    team: item.team ?? NO_TEAM,
    state: stateOf(item.state),
    estimate:
      item.estimate === null
        ? null
        : {
            min: item.estimate.min ?? item.estimate.median,
            median: item.estimate.median,
            max: item.estimate.max ?? item.estimate.median,
          },
    blockers: [...item.blockers],
  }))
}

function toneOf(state: StateCategory, defaulted: boolean): string {
  if (state.finished) return 'done'
  if (defaulted) return 'defaulted'
  if (state === StateCategory.Review) return 'review'
  if (state === StateCategory.Started) return 'started'
  return 'todo'
}

function estimateWords(bar: BarFacts) {
  const { min, median, max } = bar.estimate
  if (bar.state.finished) return `done at ${num(median)} days`
  if (bar.defaulted) return `no estimate: the team default of ${num(median)} days`
  if (!bar.ranged) return `${num(median)} days with no range`
  return `${min}, ${median} and ${max} days`
}

/** The items of a plan, by ID, for its bars. */
interface StickPlan {
  itemOf: ReadonlyMap<string, StickItem>
  planOf: ReadonlyMap<string, PlanItem>
  /** The items that each item blocks. */
  blocks: ReadonlyMap<string, string[]>
}

function stickPlan(items: readonly StickItem[], plan: readonly PlanItem[]): StickPlan {
  const itemOf = new Map(items.map(item => [item.id, item]))
  const planOf = new Map(plan.map(item => [item.id, item]))
  const blocks = new Map<string, string[]>()
  for (const item of items)
    for (const blocker of new Set(item.blockers))
      if (itemOf.has(blocker)) blocks.set(blocker, [...(blocks.get(blocker) ?? []), item.id])
  return { itemOf, planOf, blocks }
}

/** True for a card with a minimum and a maximum. */
const isRanged = ({ estimate }: StickItem) => estimate?.min != null && estimate.max != null

type BarFacts = Pick<StickBar, 'state' | 'estimate' | 'defaulted' | 'ranged'>

/** From start + minimum to start + maximum, for an open bar with a range (FR-5). */
function rangeOfBar(bar: Bar, { state, estimate, ranged }: BarFacts): StickBar['range'] {
  if (state.finished || !(bar.length > 0) || !(ranged || bar.defaulted)) return null
  return { from: bar.start + estimate.min, to: bar.start + estimate.max }
}

/** One bar of the stick. `shown` has the IDs with a bar. */
function toStickBar(bar: Bar, plan: StickPlan, shown: ReadonlySet<string>): StickBar {
  const item = plan.itemOf.get(bar.id)!
  const { state, estimate: given } = plan.planOf.get(bar.id)!
  const estimate = given ?? TEAM_DEFAULT_ESTIMATE
  const facts = { state, estimate, defaulted: bar.defaulted, ranged: isRanged(item) }
  const team = item.team ?? NO_TEAM
  const blockers = [...new Set(item.blockers)]
  return {
    id: bar.id,
    start: bar.start,
    end: bar.end,
    group: bar.lane ?? team,
    label: bar.id,
    description: `${item.title}, ${estimateWords(facts)}, starts at ${num(bar.start)}, ${stateWord(state)}`,
    range: rangeOfBar(bar, facts),
    after: blockers.filter(id => shown.has(id)),
    tone: toneOf(state, bar.defaulted),
    critical: bar.critical,
    title: item.title,
    team,
    lane: bar.lane,
    ...facts,
    wait: bar.wait,
    slack: bar.slack,
    blockers: blockers.filter(id => plan.itemOf.has(id)),
    blocks: plan.blocks.get(bar.id) ?? [],
  }
}

function planStats(plan: readonly PlanItem[], unplaced: number): StickStats {
  const live = plan.filter(item => item.state !== StateCategory.Canceled)
  const median = (item: PlanItem) => (item.estimate ?? TEAM_DEFAULT_ESTIMATE).median
  const work = live.reduce((sum, item) => sum + median(item), 0)
  const done = live.filter(item => item.state.finished).reduce((sum, item) => sum + median(item), 0)
  return {
    work,
    done,
    left: work - done,
    unestimated: live.filter(item => item.estimate === null).length,
    unplaced,
  }
}

/** Places the work items of a plan, and gives the rows of the stick (FR-4, FR-5 and FR-7). */
export function stickOf(stickItems: readonly StickItem[], options: StickOptions): Stick {
  const { mode, lanes } = options
  const items = byNumber(stickItems)
  const teams = teamsOf(items)
  const remaining = options.remaining === true
  const defaultEstimate = TEAM_DEFAULT_ESTIMATE
  const plan = planItems(items)
  const placed = schedule(plan, { mode, lanes, teams, remaining, defaultEstimate })
  const parts = stickPlan(items, plan)
  const isGone = (bar: Bar) => remaining && parts.planOf.get(bar.id)!.state.finished
  const shown = placed.bars.filter(bar => !isGone(bar))
  const ids = new Set(shown.map(bar => bar.id))
  const groups = mode === PlaceMode.Lanes ? placed.lanes : teams
  const byRow = (a: StickBar, b: StickBar) =>
    groups.indexOf(a.group) - groups.indexOf(b.group) || a.start - b.start || compareIds(a.id, b.id)
  return {
    mode,
    remaining,
    bars: shown.map(bar => toStickBar(bar, parts, ids)).sort(byRow),
    span: placed.span,
    lanes: placed.lanes,
    loop: placed.loop,
    unplaced: placed.unplaced,
    estimated: items.some(item => item.estimate !== null),
    stats: planStats(plan, placed.unplaced.length),
    items,
  }
}

/** A mark of the band, as LatticeTimeline takes it. */
export interface StickMark {
  at: number
  label: string
  shape: 'line' | 'diamond'
}

/** The foot band of the stick, as LatticeTimeline takes it. */
export interface StickBand {
  label: string
  note: string
  from: number
  to: number
  marks: StickMark[]
}

/**
 * Where the plan ends (FR-6): the range of the span from the simulation, with its median, and a
 * diamond at the span of the medians. Before the simulation ends, the diamond only.
 */
export function bandOf(stick: Stick, range: SpanRange | null): StickBand {
  const medians: StickMark = { at: stick.span, label: '', shape: 'diamond' }
  if (range === null)
    return {
      label: 'The plan ends',
      note: 'The range comes next',
      from: stick.span,
      to: stick.span,
      marks: [medians],
    }
  // A tenth of a day is 2.4 px at the default scale of LatticeTimeline: enough for the band.
  const [p10, p50, p90] = [range.p10, range.p50, range.p90].map(tenth) as [number, number, number]
  return {
    label: 'The plan ends',
    note: `${DEFAULT_RUNS.toLocaleString('en')} runs of the ranges`,
    from: p10,
    to: p90,
    marks: [
      { at: p10, label: `min ${num(range.p10)}`, shape: 'line' },
      { at: p50, label: `median ${num(range.p50)}`, shape: 'line' },
      { at: p90, label: `max ${num(range.p90)}`, shape: 'line' },
      medians,
    ],
  }
}

/** The card "The plan ends" of the panel of a bar: the range of the span and its median. */
export function planEndsText(range: SpanRange | null): string {
  if (range === null) return 'The range comes next.'
  return `Between ${num(range.p10)} and ${num(range.p90)} days, median ${num(range.p50)}, in ${DEFAULT_RUNS.toLocaleString('en')} runs of the ranges.`
}

/**
 * The stats line of the stick (FR-6): the range of the span, the span of the medians, the work
 * in days, and the items with no estimate or with no place.
 */
export function statsOf(stick: Stick, range: SpanRange | null): string[] {
  const { stats } = stick
  return [
    range === null
      ? 'Span: the range comes next'
      : `Span ${num(range.p10)} to ${num(range.p90)} days, median ${num(range.p50)}`,
    `The medians alone ${num(stick.span)} days`,
    `Work ${num(stats.work)} days · done ${num(stats.done)} · left ${num(stats.left)}`,
    ...(stats.unestimated > 0 ? [`No estimate ${stats.unestimated}`] : []),
    ...(stats.unplaced > 0 ? [`Not placed ${stats.unplaced}`] : []),
  ]
}

/** The message of a loop of blockers: the items that have no place, and the loop. */
export function loopOf(stick: Stick): { title: string; text: string } | null {
  if (stick.unplaced.length === 0) return null
  return {
    title: `Not placed: ${listOf(stick.unplaced)}.`,
    text: `They block each other in a loop: ${stick.loop.join(' → ')}. Remove one blocker to place them.`,
  }
}

/**
 * The team that gets the lane control of the stick: the team with the most open items. On a
 * tie, the team of the lower item number.
 */
export function mainTeamOf(items: readonly StickItem[]): string | null {
  const open = new Map<string, number>()
  for (const item of byNumber(items)) {
    const team = item.team ?? NO_TEAM
    open.set(team, (open.get(team) ?? 0) + (stateOf(item.state).finished ? 0 : 1))
  }
  let main: string | null = null
  for (const [team, count] of open) if (main === null || count > open.get(main)!) main = team
  return main
}

/** What a Web Worker gets: the items and the options, as plain data. */
export interface StickRequest {
  items: readonly StickItem[]
  /** The value of a PlaceMode. */
  mode: string
  lanes?: Readonly<Record<string, number>> | undefined
  remaining?: boolean | undefined
  runs?: number | undefined
  seed?: number | undefined
}

const simulateOptions = (request: StickRequest) => ({
  mode: PlaceMode.valueFor(request.mode) ?? PlaceMode.Blockers,
  lanes: request.lanes,
  teams: teamsOf(request.items),
  remaining: request.remaining === true,
  defaultEstimate: TEAM_DEFAULT_ESTIMATE,
  runs: request.runs,
  seed: request.seed,
})

/** The range of the span of a plan (FR-6), from plain data: the Web Worker of the stick calls it. */
export function simulateStick(request: StickRequest): SpanRange {
  return simulate(planItems(byNumber(request.items)), simulateOptions(request))
}

/** One bar of the plan end: the runs that end from `from` to `to` days. */
export interface EndBin {
  from: number
  to: number
  runs: number
}

/** The bars of the plan end: 16 bars of one width, from the lowest to the highest end. */
export const END_BINS = 16

/**
 * Puts each sorted span in one of the bars of the plan end. The bars go from the 1st to the 99th
 * percentile, so a few long runs do not make each bar wide: the first and the last bar also count
 * the runs outside.
 */
export function endBins(spans: readonly number[]): EndBin[] {
  const lo = spans[Math.floor(spans.length * 0.01)] ?? 0
  const hi = spans[Math.max(0, Math.ceil(spans.length * 0.99) - 1)] ?? 0
  if (hi === lo) return spans.length === 0 ? [] : [{ from: lo, to: hi, runs: spans.length }]
  const width = (hi - lo) / END_BINS
  const bins = Array.from({ length: END_BINS }, (_, i) => ({
    from: lo + i * width,
    to: i === END_BINS - 1 ? hi : lo + (i + 1) * width,
    runs: 0,
  }))
  for (const span of spans)
    bins[Math.min(END_BINS - 1, Math.max(0, Math.floor((span - lo) / width)))]!.runs++
  return bins
}

/** What the Web Worker gets for the forecast panel: the stick and the history of the team. */
export interface OutlookRequest extends StickRequest {
  history: TeamHistory
}

/** The forecast panel of a stick (FR-6 and FR-24): the range, the plan end and the forecast. */
export interface Outlook {
  range: SpanRange
  ends: EndBin[]
  forecast: Forecast
}

/** The forecast panel of a stick, from plain data: the Web Worker of the stick calls it. */
export function outlookOf(request: OutlookRequest): Outlook {
  const items = planItems(byNumber(request.items))
  const options = simulateOptions(request)
  const { spans, share } = simulateRuns(items, options)
  return {
    range: rangeOf(spans, share),
    ends: endBins(spans),
    forecast: forecast(items, request.history, options),
  }
}

/** The panel of a selected bar (NFR-5: Enter opens its reasons). */
export interface StickReasons {
  id: string
  /** The title of the item, with no ID. */
  name: string
  title: string
  /** The lane or the team, and the state. */
  place: string
  lane: string
  state: string
  lines: string[]
  blockedBy: string[]
  blocks: string[]
}

/**
 * The bar to start next, which the panel shows first (board Stick): the first bar to do whose
 * blockers are done or in review. A blocker with no bar is done work. Null when no bar is ready.
 */
export function nextBarOf(stick: Stick): string | null {
  const tones = new Map(stick.bars.map(bar => [bar.id, bar.tone]))
  const ready = (id: string) => ['done', 'review', undefined].includes(tones.get(id))
  return stick.bars.find(bar => bar.tone === 'todo' && bar.after.every(ready))?.id ?? null
}

/** The words of the estimate of a bar, and where the bar ends with it. */
function estimateReason(bar: StickBar): string {
  const { min, median, max } = bar.estimate
  if (bar.state.finished) return `Done at ${num(median)} days.`
  if (bar.defaulted)
    return `No estimate. The stick uses the team default: minimum ${min}, median ${median}, maximum ${max} days.`
  const ends = `With the median it ends at ${num(bar.end)}`
  if (!bar.ranged) return `Median ${median} days, with no range. ${ends}.`
  return `${ends}, and with the range between ${num(bar.start + min)} and ${num(bar.start + max)}.`
}

/** Why a bar starts where it starts. */
function startReason(stick: Stick, bar: StickBar): string {
  const { kind, on } = bar.wait
  const start = num(bar.start)
  const holder = on && stick.bars.find(candidate => candidate.id === on.id)
  if (kind === WaitKind.After && on)
    return `It starts at ${start} days, after ${on.id} (${holder?.title ?? on.id}).`
  if (kind === WaitKind.Lane && on)
    return `It starts at ${start} days, because the lane ${on.lane} does ${on.id} until ${num(holder?.end ?? bar.start)}.`
  if (bar.blockers.length === 0) return 'It starts at 0: it has no blocker.'
  return 'It starts at 0: its blockers are done.'
}

/** The slack of a bar or its place in the chain, and its share of the runs. */
function spanReason(
  stick: Stick,
  bar: StickBar,
  share: Readonly<Record<string, number>> | null,
): string {
  const shareWords =
    share === null
      ? 'The share of the runs comes when the range is ready.'
      : `It sets the span in ${Math.round((share[bar.id] ?? 0) * 100)}% of the runs.`
  if (stick.mode === PlaceMode.Blockers)
    return `Slack ${num(bar.slack ?? 0)} days with the medians. ${shareWords}`
  return `${bar.critical ? 'It is in the chain that sets the span. Another lane can shorten this chain.' : 'It is not in the chain that sets the span.'} ${shareWords}`
}

/** The parts of the panel that come from the item and from its place. */
function panelOf(stick: Stick, item: StickItem, lane: string, stateNow: StateCategory) {
  const state = stateWord(stateNow)
  const isItem = (id: string) => stick.items.some(candidate => candidate.id === id)
  return {
    id: item.id,
    name: item.title,
    title: `${item.id} ${item.title}`,
    place: `${lane} · ${state}`,
    lane,
    state,
    blockedBy: [...new Set(item.blockers)].filter(isItem),
    blocks: stick.items.filter(other => other.blockers.includes(item.id)).map(other => other.id),
  }
}

/**
 * Why a bar is where it is: its estimates, why it starts there, its slack, and how often it sets
 * the span. `share` is null while the simulation runs. Null for an item that is not in the plan.
 */
export function reasonsOf(
  stick: Stick,
  id: string,
  share: Readonly<Record<string, number>> | null,
): StickReasons | null {
  const item = stick.items.find(candidate => candidate.id === id)
  if (item === undefined) return null
  const bar = stick.bars.find(candidate => candidate.id === id)
  if (bar !== undefined)
    return {
      ...panelOf(stick, item, bar.lane ?? bar.team, bar.state),
      lines: [estimateReason(bar), startReason(stick, bar), spanReason(stick, bar, share)],
    }
  if (!stick.unplaced.includes(id)) return null
  return {
    ...panelOf(stick, item, item.team ?? NO_TEAM, stateOf(item.state)),
    lines: ['This item is in a loop of blockers, so the stick does not place it.'],
  }
}

/* The edits of the stick over issues (FR-16) ----------------------------------------------- */

/**
 * The items that can block `id`: not the item, not an item that it waits for now (directly or
 * through another), and not an item that waits for it, because that makes a loop.
 */
export function blockerChoices(items: readonly StickItem[], id: string): string[] {
  const reach = (next: (item: StickItem) => readonly string[]) => {
    const seen = new Set<string>()
    const walk = (from: string) => {
      const item = items.find(candidate => candidate.id === from)
      for (const other of item ? next(item) : [])
        if (!seen.has(other)) {
          seen.add(other)
          walk(other)
        }
    }
    walk(id)
    return seen
  }
  const before = reach(item => item.blockers)
  const after = reach(item =>
    items.filter(other => other.blockers.includes(item.id)).map(o => o.id),
  )
  return byNumber(items)
    .map(item => item.id)
    .filter(other => other !== id && !before.has(other) && !after.has(other))
}

/** An estimate with a new median. The minimum and the maximum move to keep min ≤ median ≤ max. */
export function withMedian(estimate: EstimateInput, median: number): EstimateInput {
  const { min = null, max = null } = estimate
  return {
    min: min === null ? null : Math.min(min, median),
    median,
    max: max === null ? null : Math.max(max, median),
  }
}

/** A dragged length in days, on the nearest half day and never under a half day. */
export const snapDays = (days: number): number => Math.max(0.5, Math.round(days * 2) / 2)
