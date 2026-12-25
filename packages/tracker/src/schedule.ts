// The schedule engine of the story stick (Kiln Tracker PRD FR-4). A pure function: the same
// items and options give the same bars. The shared vectors in `spec/vectors` fix its output
// (NFR-2). The axis is in days: no bar has a date.
import { PlaceMode, StateCategory, WaitKind } from './enums.ts'
import type { Estimate } from './estimate.ts'

/** One item of a plan: a work item of a PRD or an issue. */
export interface PlanItem {
  id: string
  team: string
  state: StateCategory
  /** Null when the item has no estimate: the stick uses the team default. */
  estimate: Estimate | null
  /** The IDs of the items that block this item. An ID that is not in the plan does not block. */
  blockers: readonly string[]
}

export interface ScheduleOptions {
  mode: PlaceMode
  /** The lanes of each team in the lane mode. A team that is not in the list has 1 lane. */
  lanes?: Readonly<Record<string, number>> | undefined
  /** The order of the teams in the lane mode. Default: the order in which the items name them. */
  teams?: readonly string[] | undefined
  /** The estimate of an item with no estimate. */
  defaultEstimate: Estimate
  /** The view of what is left: finished work has no length. */
  remaining?: boolean | undefined
}

/** Why a bar starts where it starts, and the bar or the lane that holds it. */
export interface Wait {
  kind: WaitKind
  on?: { id: string; lane?: string }
}

export interface Bar {
  id: string
  start: number
  end: number
  length: number
  /** The lane of the bar in the lane mode, or null. */
  lane: string | null
  wait: Wait
  /** The days that the bar can move with no change to the span. Null in the lane mode. */
  slack: number | null
  /** True when the bar is on the chain that sets the span. */
  critical: boolean
  /** True when the item has no estimate, so the bar uses the team default. */
  defaulted: boolean
}

export interface Schedule {
  /** One bar for each placed item, in the order of the blockers. */
  bars: Bar[]
  /** From the start of the first bar to the end of the last bar, in days. */
  span: number
  /** The names of the lanes in the lane mode, in order. */
  lanes: string[]
  /** A loop of blockers, with its first item again at the end, or no item. */
  loop: string[]
  /** The items that a loop holds: the stick does not place them. */
  unplaced: string[]
}

/** One placed item of a prepared plan. */
export interface PreparedNode {
  item: PlanItem
  estimate: Estimate
  defaulted: boolean
  blockers: string[]
  /** The length of the bar in the plan: the median, or 0 for finished work in the remaining view. */
  length: number
  /** True for finished work in the remaining view. */
  gone: boolean
}

/** The graph of a plan: the order of the blockers, and the chain after each item. */
export interface Prepared {
  nodes: Map<string, PreparedNode>
  /** The order of the blockers: an item comes after each of its blockers. */
  order: string[]
  /** The node at each place of the order. */
  nodeAt: PreparedNode[]
  /** The places of the blockers of each place, in the order of the item. */
  blockersAt: number[][]
  /** The places of the items that each place blocks. */
  afterAt: number[][]
  /** The length of the longest chain from the start of each item to the end of the plan. */
  tail: Map<string, number>
  /** The lane mode: the order in which a ready item goes first. Lower goes first. */
  priority: Int32Array
  /** The lane mode: the lanes, and the lanes of the team of each place. */
  slots: { team: string; name: string }[]
  slotsAt: number[][]
  loop: string[]
  unplaced: string[]
  options: ScheduleOptions
}

/** Where each bar of one run goes. Each array has one entry for each place of the order. */
export interface Run {
  start: Float64Array
  end: Float64Array
  /** The lane of each bar, or -1. */
  slot: Int32Array
  wait: Uint8Array
  /** The place of the bar that holds each bar, or -1. */
  on: Int32Array
}

// The wait of a bar in a run: 0 is free, then after a blocker, then in a lane (WAIT_KINDS).
const AFTER = 1
const LANE = 2
const WAIT_KINDS = [WaitKind.Free, WaitKind.After, WaitKind.Lane]

const EPSILON = 1e-9

/** The number at the end of an ID, so KLN-9 comes before KLN-10. */
export function compareIds(a: string, b: string): number {
  const number = (id: string) => Number(/(\d+)$/.exec(id)?.[1] ?? Number.NaN)
  const [x, y] = [number(a), number(b)]
  if (Number.isNaN(x) || Number.isNaN(y) || x === y) return a < b ? -1 : a > b ? 1 : 0
  return x - y
}

/** The placed items of a plan, by ID, each with the blockers that are in the plan. */
function nodesOf(items: readonly PlanItem[], options: ScheduleOptions): Map<string, PreparedNode> {
  const nodes = new Map<string, PreparedNode>()
  for (const item of items) {
    if (item.state === StateCategory.Canceled) continue
    const gone = options.remaining === true && item.state.finished
    const estimate = item.estimate ?? options.defaultEstimate
    nodes.set(item.id, {
      item,
      estimate,
      defaulted: item.estimate === null,
      blockers: [],
      length: gone ? 0 : estimate.median,
      gone,
    })
  }
  for (const node of nodes.values())
    node.blockers = [...new Set(node.item.blockers)].filter(id => nodes.has(id))
  return nodes
}

/** The items that each item blocks. */
function blockedBy(nodes: ReadonlyMap<string, PreparedNode>): Map<string, string[]> {
  const after = new Map<string, string[]>()
  for (const [id, node] of nodes)
    for (const blocker of node.blockers) {
      const list = after.get(blocker)
      if (list === undefined) after.set(blocker, [id])
      else list.push(id)
    }
  return after
}

/** The order of the blockers (Kahn), first in, first out. An item of a loop is not in it. */
function orderOf(
  nodes: ReadonlyMap<string, PreparedNode>,
  after: ReadonlyMap<string, string[]>,
): string[] {
  const waiting = new Map([...nodes].map(([id, node]) => [id, node.blockers.length]))
  const order = [...nodes.keys()].filter(id => waiting.get(id) === 0)
  for (let next = 0; next < order.length; next++)
    for (const id of after.get(order[next] as string) ?? []) {
      const left = (waiting.get(id) ?? 0) - 1
      waiting.set(id, left)
      if (left === 0) order.push(id)
    }
  return order
}

/** A loop of the unplaced items, with its first item again at the end. */
function findLoop(nodes: ReadonlyMap<string, PreparedNode>, unplaced: string[]): string[] {
  if (unplaced.length === 0) return []
  // Each unplaced item has an unplaced blocker, so the walk comes back to an item it saw.
  const held = new Set(unplaced)
  const seen: string[] = []
  let current = unplaced[0] as string
  while (!seen.includes(current)) {
    seen.push(current)
    current = nodes.get(current)?.blockers.find(id => held.has(id)) as string
  }
  return [...seen.slice(seen.indexOf(current)), current]
}

/** The length of the longest chain from the start of each place to the end of the plan. */
function tailsOf(nodeAt: PreparedNode[], afterAt: number[][]): Float64Array {
  const tailAt = new Float64Array(nodeAt.length)
  for (let index = nodeAt.length - 1; index >= 0; index--) {
    let longest = 0
    for (const other of afterAt[index] as number[])
      longest = Math.max(longest, tailAt[other] as number)
    tailAt[index] = (nodeAt[index] as PreparedNode).length + longest
  }
  return tailAt
}

/**
 * The lane mode: the ready item with the lowest rank of state goes first, then the one with the
 * longest chain after it, then the lowest ID.
 */
function prioritiesOf(nodeAt: PreparedNode[], order: string[], tailAt: Float64Array): Int32Array {
  const byPriority = order
    .map((_, index) => index)
    .sort(
      (a, b) =>
        (nodeAt[a] as PreparedNode).item.state.rank - (nodeAt[b] as PreparedNode).item.state.rank ||
        (tailAt[b] as number) - (tailAt[a] as number) ||
        compareIds(order[a] as string, order[b] as string),
    )
  const priority = new Int32Array(order.length)
  byPriority.forEach((index, rank) => (priority[index] = rank))
  return priority
}

/** The lanes of each team, in the order of the teams. */
function slotsOf(nodes: ReadonlyMap<string, PreparedNode>, options: ScheduleOptions) {
  const teams = options.teams ?? [...new Set([...nodes.values()].map(node => node.item.team))]
  return teams.flatMap(team => {
    const count = Math.max(1, options.lanes?.[team] ?? 1)
    return Array.from({ length: count }, (_, index) => ({
      team,
      name: count > 1 ? `${team} · lane ${index + 1}` : team,
    }))
  })
}

/** Builds the graph of a plan. Each run of the simulation places the same graph again. */
export function prepare(items: readonly PlanItem[], options: ScheduleOptions): Prepared {
  const nodes = nodesOf(items, options)
  const after = blockedBy(nodes)
  const order = orderOf(nodes, after)
  const place = new Map(order.map((id, index) => [id, index]))
  const unplaced = [...nodes.keys()].filter(id => !place.has(id))
  const nodeAt = order.map(id => nodes.get(id) as PreparedNode)
  const afterAt = order.map(id => (after.get(id) ?? []).map(other => place.get(other) as number))
  const tailAt = tailsOf(nodeAt, afterAt)
  const slots = slotsOf(nodes, options)
  return {
    nodes,
    order,
    nodeAt,
    blockersAt: nodeAt.map(node => node.blockers.map(id => place.get(id) as number)),
    afterAt,
    tail: new Map(order.map((id, index) => [id, tailAt[index] as number])),
    priority: prioritiesOf(nodeAt, order, tailAt),
    slots,
    slotsAt: nodeAt.map(node =>
      slots.flatMap((slot, index) => (slot.team === node.item.team ? [index] : [])),
    ),
    loop: findLoop(nodes, unplaced),
    unplaced,
    options,
  }
}

/** A binary heap of places, with the lowest priority on top. */
class ReadyHeap {
  #items: number[] = []
  readonly #priority: Int32Array

  constructor(priority: Int32Array) {
    this.#priority = priority
  }

  get size(): number {
    return this.#items.length
  }

  push(place: number): void {
    const items = this.#items
    const priority = this.#priority
    items.push(place)
    let child = items.length - 1
    while (child > 0) {
      const parent = (child - 1) >> 1
      if ((priority[items[parent] as number] as number) <= (priority[place] as number)) break
      items[child] = items[parent] as number
      child = parent
    }
    items[child] = place
  }

  pop(): number {
    const items = this.#items
    const priority = this.#priority
    const top = items[0] as number
    const last = items.pop() as number
    if (items.length === 0) return top
    let parent = 0
    for (;;) {
      let child = 2 * parent + 1
      if (child >= items.length) break
      const right = child + 1
      if (
        right < items.length &&
        (priority[items[right] as number] as number) < (priority[items[child] as number] as number)
      )
        child = right
      if ((priority[items[child] as number] as number) >= (priority[last] as number)) break
      items[parent] = items[child] as number
      parent = child
    }
    items[parent] = last
    return top
  }
}

/** The blocker that ends last, or -1: the first one on a tie. */
function lastBlocker(blockers: number[], end: Float64Array): number {
  let last = -1
  for (const blocker of blockers)
    if (last === -1 || (end[blocker] as number) > (end[last] as number)) last = blocker
  return last
}

/** The lane that is free first, or -1: the first one on a tie. */
function firstFree(slots: number[], free: Float64Array): number {
  let lane = -1
  for (const candidate of slots)
    if (lane === -1 || (free[candidate] as number) < (free[lane] as number)) lane = candidate
  return lane
}

function placeByBlockers({ blockersAt }: Prepared, length: Float64Array, run: Run): void {
  const { start, end, wait, on } = run
  for (let place = 0; place < start.length; place++) {
    const last = lastBlocker(blockersAt[place] as number[], end)
    const from = last === -1 ? 0 : (end[last] as number)
    start[place] = from
    end[place] = from + (length[place] as number)
    if (last !== -1 && from > 0) {
      wait[place] = AFTER
      on[place] = last
    }
  }
}

/** One run in lanes: the time that each lane is free, and the last bar in it, or -1. */
interface LaneRun {
  prepared: Prepared
  length: Float64Array
  run: Run
  free: Float64Array
  lastIn: Int32Array
}

/** Puts one ready bar in the lane of its team that is free first. */
function placeInLane({ prepared, length, run, free, lastIn }: LaneRun, place: number): void {
  const days = length[place] as number
  const last = lastBlocker(prepared.blockersAt[place] as number[], run.end)
  const earliest = last === -1 ? 0 : (run.end[last] as number)
  const lane = firstFree(prepared.slotsAt[place] as number[], free)
  const laneFree = free[lane] as number
  const from = Math.max(earliest, laneFree)
  run.start[place] = from
  run.end[place] = from + days
  run.slot[place] = lane
  if (laneFree > earliest && lastIn[lane] !== -1) {
    run.wait[place] = LANE
    run.on[place] = lastIn[lane] as number
  } else if (last !== -1 && earliest > 0) {
    run.wait[place] = AFTER
    run.on[place] = last
  }
  if (days > 0) {
    free[lane] = run.end[place] as number
    lastIn[lane] = place
  }
}

/** The lane mode: list scheduling. The ready item with the lowest priority goes first. */
function placeInLanes(prepared: Prepared, length: Float64Array, run: Run): void {
  const { blockersAt, afterAt, slots } = prepared
  const lanes: LaneRun = {
    prepared,
    length,
    run,
    free: new Float64Array(slots.length),
    lastIn: new Int32Array(slots.length).fill(-1),
  }
  const waiting = Int32Array.from(blockersAt, blockers => blockers.length)
  const ready = new ReadyHeap(prepared.priority)
  for (let place = 0; place < waiting.length; place++) if (waiting[place] === 0) ready.push(place)
  while (ready.size > 0) {
    const place = ready.pop()
    placeInLane(lanes, place)
    for (const next of afterAt[place] as number[]) {
      waiting[next] = (waiting[next] as number) - 1
      if (waiting[next] === 0) ready.push(next)
    }
  }
}

/** Places each bar for the lengths of one run, in the order of the blockers. */
export function placeRun(prepared: Prepared, length: Float64Array): Run {
  const count = prepared.order.length
  const run: Run = {
    start: new Float64Array(count),
    end: new Float64Array(count),
    slot: new Int32Array(count).fill(-1),
    wait: new Uint8Array(count),
    on: new Int32Array(count).fill(-1),
  }
  if (prepared.options.mode === PlaceMode.Blockers) placeByBlockers(prepared, length, run)
  else placeInLanes(prepared, length, run)
  return run
}

/** The end of the last bar of a run. */
export function spanOfRun(run: Run): number {
  let span = 0
  for (const end of run.end) span = Math.max(span, end)
  return span
}

/**
 * The chain that sets the span of a run: from the last bar (the first one on a tie), back through
 * the bar that held each bar, while the two bars touch.
 */
export function chainOfRun(run: Run): number[] {
  const { start, end, on } = run
  let current = -1
  for (let place = 0; place < end.length; place++)
    if (current === -1 || (end[place] as number) > (end[current] as number)) current = place
  const chain: number[] = []
  while (current !== -1 && !chain.includes(current)) {
    chain.push(current)
    const holder = on[current] as number
    const touches =
      holder !== -1 && Math.abs((end[holder] as number) - (start[current] as number)) < EPSILON
    current = touches ? holder : -1
  }
  return chain
}

/** Why a bar starts where it starts, with the bar that holds it. */
function waitOf(run: Run, place: number, order: string[], lane: string | null): Wait {
  const kind = WAIT_KINDS[run.wait[place] as number] as WaitKind
  const holder = run.on[place] as number
  if (holder === -1) return { kind }
  const id = order[holder] as string
  return { kind, on: kind === WaitKind.Lane ? { id, lane: lane as string } : { id } }
}

/** Places the bars of a plan with the medians (FR-4). */
export function schedule(items: readonly PlanItem[], options: ScheduleOptions): Schedule {
  const prepared = prepare(items, options)
  const { order, nodeAt, afterAt } = prepared
  const length = Float64Array.from(nodeAt, node => node.length)
  const run = placeRun(prepared, length)
  const span = spanOfRun(run)
  const chain = new Set(chainOfRun(run))

  // Slack, by blockers only: the latest end that does not move the span, less the end.
  const latest = new Float64Array(order.length).fill(span)
  if (options.mode === PlaceMode.Blockers)
    for (let place = order.length - 1; place >= 0; place--)
      for (const next of afterAt[place] as number[])
        latest[place] = Math.min(
          latest[place] as number,
          (latest[next] as number) - (length[next] as number),
        )

  const bars = order.map((id, place): Bar => {
    const node = nodeAt[place] as PreparedNode
    const end = run.end[place] as number
    const lane = run.slot[place] as number
    const laneName = lane === -1 ? null : (prepared.slots[lane]?.name ?? null)
    return {
      id,
      start: run.start[place] as number,
      end,
      length: node.length,
      lane: laneName,
      wait: waitOf(run, place, order, laneName),
      slack: options.mode === PlaceMode.Blockers ? (latest[place] as number) - end : null,
      critical: chain.has(place) && node.length > 0,
      defaulted: node.defaulted,
    }
  })
  return {
    bars,
    span,
    lanes: options.mode === PlaceMode.Lanes ? prepared.slots.map(slot => slot.name) : [],
    loop: prepared.loop,
    unplaced: prepared.unplaced,
  }
}
