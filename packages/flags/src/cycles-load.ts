// The load of the feature cycles (Kiln Tracker WI-32), as a Switchyard machine. It is in a
// package, because the app compiles legacy decorators and Switchyard needs the TC39 decorators.
import { always, invoke, Machine, State, transition } from '@switchyard-ts/core'
import type { KilnServerPort } from '@kiln/host'
import type { CyclesAnswer } from './cycles.ts'

/** What the page of the feature cycles shows. */
export class CyclesState extends State {
  declare private readonly brand: never
  static Idle = CyclesState.of('idle')
  /** One read of GET /cycles. A new read stops the read before it. */
  static Loading = CyclesState.of('loading')
  static Ready = CyclesState.of('ready')
  /** The server answered 403: the user is in no team. */
  static NoTeam = CyclesState.of('noTeam')
  /** The build has no Kiln server. */
  static NoServer = CyclesState.of('noServer')
  /** The server did not answer, sent another status, or sent a bad answer. */
  static Failed = CyclesState.of('failed')
}

/** The outcome of a request that is not an answer. */
class Refused extends Error {
  constructor(readonly to: CyclesState) {
    super(to.value)
  }
}

export class CyclesLoad extends Machine<CyclesState> {
  answer: CyclesAnswer | null = null
  error: string | null = null
  /** Where Failed goes: NoTeam, NoServer, or Failed itself. */
  refused: CyclesState | null = null

  readonly #server: () => KilnServerPort | undefined

  constructor(server: () => KilnServerPort | undefined) {
    super()
    this.#server = server
  }

  /** Reads GET /cycles again. From Loading, the old read stops. */
  @transition({ to: CyclesState.Loading })
  open(): void {}

  async #request(signal: AbortSignal): Promise<CyclesAnswer> {
    const server = this.#server()
    if (!server) throw new Refused(CyclesState.NoServer)
    const answer = await server.request('GET', '/cycles')
    if (signal.aborted) throw signal.reason
    if (answer.status === 401 || answer.status === 403) throw new Refused(CyclesState.NoTeam)
    if (answer.status !== 200) throw new Error(`The server answered ${answer.status}`)
    // The reader loads with the page, so the start of Kiln does not load it (NFR-1).
    const { readCyclesAnswer } = await import('./cycles.ts')
    if (signal.aborted) throw signal.reason
    return readCyclesAnswer(answer.body)
  }

  @invoke(CyclesState.Loading, { onDone: CyclesState.Ready, onError: CyclesState.Failed })
  async read(signal: AbortSignal): Promise<void> {
    this.error = null
    this.refused = null
    try {
      this.answer = await this.#request(signal)
    } catch (error) {
      if (signal.aborted) throw error
      this.refused = error instanceof Refused ? error.to : null
      this.answer = null
      this.error = error instanceof Error ? error.message : 'The Kiln server did not answer'
      throw error
    }
  }

  @always({
    from: CyclesState.Failed,
    to: CyclesState.NoTeam,
    guard: (m: CyclesLoad) => m.refused === CyclesState.NoTeam,
  })
  noTeam(): void {}

  @always({
    from: CyclesState.Failed,
    to: CyclesState.NoServer,
    guard: (m: CyclesLoad) => m.refused === CyclesState.NoServer,
  })
  noServer(): void {}
}

export const settledOf = (load: CyclesLoad) => !load.matches(CyclesState.Loading)
