// The polish ladder of a pull request (FR-14 and FR-15 of the ladders and insights PRD): the
// health of each rung, and the mark Stale or Restacked. The compare call of GitHub finds the
// commits after the last round. A stale ladder has a due round. A branch that moved onto a new
// base is restacked, and has no due round.
import { REST, type CompareAnswer, type Method, type Read, type RestAnswer } from '@kiln/github'
import type { Group } from './groups.ts'
import { loadLadders, type Ladder, type LaddersCache } from './ladders.ts'
import type { GraphQLCall } from './load.ts'
import type { PullRequest } from './model.ts'

type PolishValue = 'none' | 'ok' | 'stale' | 'restacked'

/** The parts of a ladder that the strip of the design canvas shows, past the health of each round. */
export interface LadderDetail {
  /** The count of open findings after each round, first round first. */
  opens?: readonly number[]
  /** The short SHA of the head after the last round. */
  head?: string
  /** The commits on the branch after the last round (ahead_by of the compare call). */
  ahead?: number
  /** True when the head of the pull request is the head of the last round. */
  current?: boolean
  /** The review level of the last round, for example `medium`. */
  level?: string
}

/** "+1.9", "−9": the change of the health, to one decimal. */
const signed = (change: number) => {
  const value = Math.abs(Number(change.toFixed(1)))
  return `${change < 0 ? '−' : '+'}${value}`
}

/** The polish ladder of a pull request: the signal word, and the parts of the ladder strip. */
export class PolishSignal {
  static None = new PolishSignal('none', [], null)

  readonly value: PolishValue
  /** The health after each round, first round first. Null when a rung has no health. */
  readonly healths: readonly (number | null)[]
  /** The health before the first round, or null when the first rung does not give it. */
  readonly before: number | null
  /** The count of open findings after each round, first round first. */
  readonly opens: readonly number[]
  /** The short SHA of the head after the last round, or an empty text. */
  readonly head: string
  /** The commits after the last round, for a stale ladder. */
  readonly ahead: number
  /** True when the head of the pull request is the head of the last round. */
  readonly current: boolean
  /** The review level of the last round, or an empty text. */
  readonly level: string

  // No parameter property: the scripts load this file with the type stripping of Node.
  constructor(
    value: PolishValue,
    healths: readonly (number | null)[],
    before: number | null,
    detail: LadderDetail = {},
  ) {
    this.value = value
    this.healths = healths
    this.before = before
    this.opens = detail.opens ?? healths.map(() => 0)
    this.head = detail.head ?? ''
    this.ahead = detail.ahead ?? 0
    this.current = detail.current ?? false
    this.level = detail.level ?? ''
  }

  /** The health after the last round, or null when the rung has none. */
  get health(): number | null {
    return this.healths.at(-1) ?? null
  }

  get rounds(): number {
    return this.healths.length
  }

  /** The number of the next round, for "Run round 2". */
  get nextRound(): number {
    return this.rounds + 1
  }

  /** The open findings after the last round. */
  get open(): number {
    return this.opens.at(-1) ?? 0
  }

  /** For example "Polish 81", "Polish 74, due" or "No rounds". */
  get word(): string {
    if (this.value === 'none') return 'No rounds'
    const polish = this.health === null ? 'Polish' : `Polish ${this.health}`
    return this.due ? `${polish}, due` : polish
  }

  /** The mark of the ladder strip: Stale, Restacked, or null (FR-15). */
  get mark(): 'Stale' | 'Restacked' | null {
    if (this.value === 'stale') return 'Stale'
    return this.value === 'restacked' ? 'Restacked' : null
  }

  /** True when the branch has commits after its last round: the strip shows a due round. */
  get due(): boolean {
    return this.value === 'stale'
  }

  /** One decimal when a health of the ladder has one (8.0, 8.6), else none (72, 81). */
  #word(health: number): string {
    const all = [...this.healths, this.before].filter((h): h is number => h !== null)
    return health.toFixed(all.some(h => !Number.isInteger(h)) ? 1 : 0)
  }

  /** The health after each round as text, with "?" for a rung with no health. */
  get healthWords(): string[] {
    return this.healths.map(h => (h === null ? '?' : this.#word(h)))
  }

  /** The health at the start of the ladder: before round 1, else after round 1. */
  get #from(): number | null {
    return this.before ?? (this.rounds > 1 ? (this.healths[0] ?? null) : null)
  }

  /**
   * The health before round 1 and after the last round, for example "6.8 → 8.7" (FR-14), as the
   * design canvas shows it.
   */
  get healthText(): string {
    const from = this.#from
    const to = this.health
    if (to === null) return ''
    return from === null ? this.#word(to) : `${this.#word(from)} → ${this.#word(to)}`
  }

  /** The change of the health over the ladder, for example "+1.9", or an empty text. */
  get deltaText(): string {
    const from = this.#from
    const to = this.health
    return from === null || to === null ? '' : signed(to - from)
  }

  /**
   * Where the ladder is (FR-15): "Up to date at a1c9e02", "Stale: 2 commits after round 1",
   * "Restacked after round 2", or "Last round at a1c9e02" when the compare call failed.
   */
  get statusText(): string {
    if (this.value === 'none') return ''
    const round = `round ${this.rounds}`
    if (this.value === 'stale')
      return `Stale: ${this.ahead} ${this.ahead === 1 ? 'commit' : 'commits'} after ${round}`
    if (this.value === 'restacked') return `Restacked after ${round}`
    return this.current ? `Up to date at ${this.head}` : `Last round at ${this.head}`
  }

  /**
   * The line under a pull request of the stack rail (board PullRequest): "87 · 3 rounds",
   * "84 · stale", "84 · restacked", or "Not polished".
   */
  get railText(): string {
    if (this.value === 'none') return 'Not polished'
    const after = this.mark?.toLowerCase() ?? this.roundsText
    return this.health === null ? after : `${this.#word(this.health)} · ${after}`
  }

  /** The last health as text, or "?" when the last rung has none. */
  get #last(): string {
    return this.health === null ? '?' : this.#word(this.health)
  }

  /**
   * The ladder line of a work item card (board Plan): "86 after 2 rounds", "84, stale since
   * round 1", "84, restacked after round 1", or "No rounds yet".
   */
  get lineText(): string {
    if (this.value === 'none') return 'No rounds yet'
    if (this.value === 'stale') return `${this.#last}, stale since round ${this.rounds}`
    if (this.value === 'restacked') return `${this.#last}, restacked after round ${this.rounds}`
    return `${this.#last} after ${this.roundsText}`
  }

  /** The Health cell of the requirements table (board Plan): "86 · none open", "84 · stale, 1 open", or "No rounds". */
  get healthNote(): string {
    if (this.value === 'none') return 'No rounds'
    const open = this.open === 0 ? 'none open' : `${this.open} open`
    return `${this.#last} · ${this.mark ? `${this.mark.toLowerCase()}, ` : ''}${open}`
  }

  /** The chip of a row of "Polish ladders of the plan": "None open", "Stale · 1 open", or "No rounds". */
  get openChip(): string {
    if (this.value === 'none') return 'No rounds'
    const open = this.open === 0 ? 'None open' : `${this.open} open`
    return this.mark ? `${this.mark} · ${open}` : open
  }

  /** The rounds and the level of the last round (joined design): "3 rounds · level medium". */
  get aboutText(): string {
    return this.level ? `${this.roundsText} · level ${this.level}` : this.roundsText
  }

  /** The count of rounds, for the accessible name: "2 rounds". */
  get roundsText(): string {
    return `${this.rounds} ${this.rounds === 1 ? 'round' : 'rounds'}`
  }
}

/** Where the head of the pull request is from the head of the last round. */
export type CompareStatus = CompareAnswer['status']

type LadderLike = Pick<Read<Ladder>, 'rungs'>

/** The parts of the compare answer that Kiln keeps. */
export type Compare = Pick<CompareAnswer, 'status' | 'ahead_by'>

/** The value of each compare status. Another status, or a failed call, gives no mark. */
const VALUES: Partial<Record<CompareStatus, PolishValue>> = {
  ahead: 'stale',
  diverged: 'restacked',
}

/**
 * The polish signal of a ladder. `compare` is the status of the compare call from the head of the
 * last round to the head of the pull request, or null when the call failed, and `ahead` its
 * ahead_by. "ahead" is stale and due. "diverged" is a branch that moved onto a new base:
 * restacked, with no due. "identical" is up to date.
 * shortcut: a rebase with new commits is also "diverged", so it shows no due; compare the patch
 * IDs when the owners ask for it.
 */
export function polishOf(
  ladder: LadderLike | null,
  compare: CompareStatus | null,
  ahead = 0,
): PolishSignal {
  const rungs = ladder?.rungs ?? []
  if (rungs.length === 0) return PolishSignal.None
  const healths = rungs.map(rung => rung.health.findLast(h => h !== null) ?? null)
  const first = rungs[0]!.health
  const before = first.length > 1 ? (first[0] ?? null) : null
  const value = (compare === null ? undefined : VALUES[compare]) ?? 'ok'
  return new PolishSignal(value, healths, before, {
    opens: rungs.map(rung => Object.values(rung.open).reduce((sum, n) => sum + n, 0)),
    head: rungs.at(-1)!.head,
    ahead: value === 'stale' ? ahead : 0,
    current: compare === 'identical',
    ...(rungs.at(-1)!.level ? { level: rungs.at(-1)!.level } : {}),
  })
}

export type RestCall = (
  method: Method,
  path: string,
  options: Record<string, never>,
) => Promise<RestAnswer<unknown>>

/**
 * The status of each compare call of this session. Two commits never change, so the status of a
 * pair never changes. Memory only (NFR-6). A failed call is not kept, so the next read tries again.
 */
export class CompareCache {
  #byPair = new Map<string, Compare>()

  get(key: string): Compare | undefined {
    return this.#byPair.get(key)
  }

  put(key: string, compare: Compare): void {
    this.#byPair.set(key, compare)
  }

  clear(): void {
    this.#byPair.clear()
  }
}

async function compareOf(
  rest: RestCall,
  pr: PullRequest,
  base: string,
  cache: CompareCache,
): Promise<Compare | null> {
  const key = `${pr.repo}:${base}...${pr.headOid}`
  const known = cache.get(key)
  if (known !== undefined) return known
  const [owner = '', repo = ''] = pr.repo.split('/')
  try {
    const answer = await rest(
      REST.compare.method,
      REST.compare.path(owner, repo, base, pr.headOid),
      {},
    )
    const { status, ahead_by } = answer.data as CompareAnswer
    cache.put(key, { status, ahead_by })
    return { status, ahead_by }
  } catch {
    return null
  }
}

/**
 * The polish signal of each pull request, by node id: the ladders query of loadLadders, then one
 * compare call for each pull request with a ladder. A failed ladders query gives No rounds, and
 * a failed compare call gives the health with no due (FR-15).
 */
export async function loadPolish(
  graphql: GraphQLCall,
  rest: RestCall,
  prs: readonly PullRequest[],
  ladders: LaddersCache,
  compares: CompareCache,
  folderOf?: (repo: string) => string,
): Promise<Map<string, PolishSignal>> {
  let found = new Map<string, Read<Ladder> | null>()
  try {
    found = await loadLadders(graphql, prs, ladders, folderOf)
  } catch {
    // FR-13: a failed read shows no ladder and no error.
  }
  const signals = await Promise.all(
    prs.map(async pr => {
      const ladder = found.get(pr.id) ?? null
      const last = ladder?.rungs.at(-1)
      if (last === undefined) return [pr.id, PolishSignal.None] as const
      const compare = await compareOf(rest, pr, last.head, compares)
      return [pr.id, polishOf(ladder, compare?.status ?? null, compare?.ahead_by)] as const
    }),
  )
  return new Map(signals)
}

/** The groups with the polish signal of each member. A member with no entry gets No rounds. */
export function withPolish(groups: Group[], polish: Map<string, PolishSignal>): Group[] {
  return groups.map(group => ({
    ...group,
    members: group.members.map(member => ({
      ...member,
      signals: { ...member.signals, polish: polish.get(member.pr.id) ?? PolishSignal.None },
    })),
  }))
}
