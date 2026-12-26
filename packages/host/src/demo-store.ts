// The demo store of the site demo (three-pane plan TP-9). The demo calls no network, so each write
// of the demo goes here: a merge, a control of Operate, the team livery. The recorded answers of
// FakeHost read the store, so each screen shows the change until a reload.
import type { ListNode } from '@kiln/github'
import type { KilnServerAnswer } from './host.ts'
import { OPERATE_NOW } from './operate-fixtures.ts'
import { DEMO_INSTALLATIONS } from './connections-fixtures.ts'

/** The steps of a rollout, as `ROLLOUT_STEPS` of @kiln/flags (the host does not import it). */
const STEPS = [5, 25, 50, 100]

type Control = 'step' | 'halt' | 'restart'

interface FlagWire {
  key: string
  source: string
  exposure: number
  status: string
}

interface AuditWire {
  action: string
  flag: string
  actor: string
  reason: string
  at: string
  before: number | null
  after: number | null
}

/** The user of the demo. */
const LOGIN = 'joegaudet'

export class DemoStore {
  readonly #merged = new Set<string>()
  readonly #operate: ((environment: string) => Record<string, unknown>) | null
  /** The flags and the audit log of each environment after its first control. */
  readonly #environments = new Map<string, Record<string, unknown>>()
  #livery: unknown = null
  /** The installs of the Kiln GitHub App that a remove of the Connections settings removed. */
  readonly #removed = new Set<number>()
  #writes = 0

  constructor(options: { operate?: (environment: string) => Record<string, unknown> } = {}) {
    this.#operate = options.operate ?? null
  }

  merge(repo: string, number: number): void {
    this.#merged.add(`${repo}#${number}`)
  }

  isMerged(repo: string, number: number): boolean {
    return this.#merged.has(`${repo}#${number}`)
  }

  /**
   * The nodes of the list with no merged pull request, as GitHub gives them after a merge: the
   * stack has one pull request less, the positions close the gap, and the pull request on the
   * merged one gets its base.
   */
  list(nodes: ListNode[]): ListNode[] {
    const repoOf = (node: ListNode) => node.repository.nameWithOwner
    const merged = nodes.filter(node => this.isMerged(repoOf(node), node.number))
    if (merged.length === 0) return nodes
    const baseOf = new Map(merged.map(node => [`${repoOf(node)}:${node.headRefName}`, node]))
    const kept = nodes
      .filter(node => !merged.includes(node))
      .map(node => {
        let base = node.baseRefName
        for (let gone = baseOf.get(`${repoOf(node)}:${base}`); gone;)
          gone = baseOf.get(`${repoOf(node)}:${(base = gone.baseRefName)}`)
        return { ...node, baseRefName: base }
      })
    return kept.map(node => {
      if (!node.stack || !node.stackEntry) return node
      const stack = node.stack
      const mates = kept.filter(
        other => repoOf(other) === repoOf(node) && other.stack?.number === stack.number,
      )
      const below = mates.filter(
        other => (other.stackEntry?.position ?? 0) < (node.stackEntry?.position ?? 0),
      )
      return {
        ...node,
        stack: { ...stack, size: mates.length },
        stackEntry: { position: below.length + 1 },
      }
    })
  }

  /** The answer of GET /operate of one environment. */
  answer(environment: string): Record<string, unknown> {
    const kept = this.#environments.get(environment)
    if (kept) return structuredClone(kept)
    if (!this.#operate) throw new Error('This demo store has no Operate answer')
    return this.#operate(environment)
  }

  /** POST /operate/flags/{key}/{control}, as the Kiln server answers it. */
  control(environment: string, key: string, control: Control): KilnServerAnswer {
    const answer = this.answer(environment)
    const flag = (answer['flags'] as FlagWire[]).find(f => f.key === key && f.source === 'benchdog')
    if (!flag) return { status: 404, body: { error: `No flag ${key}` } }
    const before = flag.exposure
    let reason: string
    if (control === 'halt') {
      Object.assign(flag, { exposure: 0, status: 'halted' })
      reason = `${LOGIN} halted ${key} in Kiln`
    } else if (control === 'restart') {
      Object.assign(flag, { exposure: 0.05, status: 'rolling-out' })
      reason = `${LOGIN} started ${key} again at 5% in Kiln`
    } else {
      const percent = STEPS.find(step => step > Math.round(before * 100))
      if (percent === undefined)
        return { status: 409, body: { error: `The rollout of ${key} is at 100%` } }
      Object.assign(flag, {
        exposure: percent / 100,
        status: percent === 100 ? 'live' : 'rolling-out',
      })
      reason = `${LOGIN} stepped ${key} to ${percent}% in Kiln`
    }
    const entry: AuditWire = {
      action: control === 'halt' ? 'flag.kill' : 'flag.update',
      flag: key,
      actor: 'Kiln',
      reason,
      // One minute after the recorded answer for each write, so the newest entry is first.
      at: new Date(OPERATE_NOW + ++this.#writes * 60_000).toISOString(),
      before,
      after: flag.exposure,
    }
    answer['audit'] = [entry, ...(answer['audit'] as AuditWire[])]
    this.#environments.set(environment, answer)
    return { status: 200, body: structuredClone(answer) }
  }

  /** GET and PUT /team/livery: 404 until a save, then the saved livery. */
  livery(method: 'GET' | 'PUT', body: unknown): KilnServerAnswer {
    if (method === 'PUT') this.#livery = structuredClone(body)
    return this.#livery === null
      ? { status: 404, body: { error: 'The team has no livery.' } }
      : { status: 200, body: structuredClone(this.#livery) }
  }

  /** GET /user/installations: the installs of the demo, with no removed one. */
  installations(): Record<string, unknown> {
    const installations = DEMO_INSTALLATIONS.filter(i => !this.#removed.has(i.id))
    return structuredClone({ total_count: installations.length, installations })
  }

  /** POST /github/installations/{id}/remove of the Kiln server. */
  removeInstallation(id: number): KilnServerAnswer {
    if (this.#removed.has(id) || !DEMO_INSTALLATIONS.some(i => i.id === id))
      return { status: 404, body: { error: 'Kiln has no such connection' } }
    this.#removed.add(id)
    return { status: 200, body: { removed: id } }
  }
}
