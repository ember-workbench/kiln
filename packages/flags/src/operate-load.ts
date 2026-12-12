// The load of Operate (Kiln Tracker FR-3, WI-6) and the controls of a Benchdog rollout, as a
// Switchyard machine. It is in a package, because the app compiles legacy decorators and
// Switchyard needs the TC39 decorators.
import { always, invoke, Machine, State, transition } from '@switchyard-ts/core'
import { defineValue, readValue, text } from '@kiln/github'
import type { KilnServerPort } from '@kiln/host'
import type { FlagControl, OperateAnswer } from './operate.ts'

/** What Operate shows. */
export class OperateState extends State {
  declare private readonly brand: never
  /** Nothing is open yet. */
  static Idle = OperateState.of('idle')
  /** One read of GET /operate. A new read stops the read before it. */
  static Loading = OperateState.of('loading')
  /** The page shows the answer. */
  static Ready = OperateState.of('ready')
  /** A control runs. The page keeps the answer and disables the controls. */
  static Running = OperateState.of('running')
  /** The server answered 401 or 403: the user is not an owner (FR-3). */
  static OwnersOnly = OperateState.of('ownersOnly')
  /** The build has no Kiln server. */
  static NoServer = OperateState.of('noServer')
  /** The server did not answer, or sent another status. */
  static Failed = OperateState.of('failed')
}

/** The error of a refused control, such as "The rollout of a.b is at 100%". */
const ErrorValue = defineValue<{ error: string }>('operate-error', { error: text() })

const errorOf = ({ status, body }: { status: number; body: unknown }) => {
  try {
    return readValue(ErrorValue, body).value.error
  } catch {
    return `The server answered ${status}`
  }
}

/** The outcome of a request that is not an answer of Operate. */
class Refused extends Error {
  constructor(readonly to: OperateState) {
    super(to.value)
  }
}

/**
 * The load of Operate and the controls of a Benchdog rollout, as a Switchyard machine. A new
 * load stops the old one, so an old answer never replaces the answer of a later environment.
 */
export class OperateLoad extends Machine<OperateState> {
  answer: OperateAnswer | null = null
  /** The error of the last control. */
  error: string | null = null
  /** Where Failed goes: OwnersOnly, NoServer, or Failed itself. */
  refused: OperateState | null = null
  #path = ''

  readonly #server: () => KilnServerPort | undefined

  constructor(server: () => KilnServerPort | undefined) {
    super()
    this.#server = server
  }

  /** Reads GET /operate for one environment. From Loading, the old read stops. */
  @transition({ to: OperateState.Loading })
  open(environment?: string): void {
    this.#path = `/operate${environment ? `?env=${encodeURIComponent(environment)}` : ''}`
  }

  /** Runs a control on the rollout of a flag, in the environment of the answer. */
  @transition({ from: OperateState.Ready, to: OperateState.Running })
  run(key: string, control: FlagControl): void {
    const environment = this.answer?.environment
    const query = environment ? `?env=${encodeURIComponent(environment)}` : ''
    this.#path = `/operate/flags/${encodeURIComponent(key)}/${control.value}${query}`
  }

  async #request(method: 'GET' | 'POST', signal: AbortSignal): Promise<OperateAnswer> {
    const server = this.#server()
    if (!server) throw new Refused(OperateState.NoServer)
    const answer = await server.request(method, this.#path)
    if (signal.aborted) throw signal.reason
    if (answer.status === 401 || answer.status === 403) throw new Refused(OperateState.OwnersOnly)
    if (answer.status !== 200) throw new Error(errorOf(answer))
    // The reader loads with Operate, so the start of Kiln does not load it (NFR-1).
    const { readOperateAnswer } = await import('./operate.ts')
    if (signal.aborted) throw signal.reason
    return readOperateAnswer(answer.body)
  }

  #fail(error: unknown, signal: AbortSignal): void {
    if (signal.aborted) return
    this.refused = error instanceof Refused ? error.to : null
    if (this.refused) this.answer = null
  }

  @invoke(OperateState.Loading, { onDone: OperateState.Ready, onError: OperateState.Failed })
  async read(signal: AbortSignal): Promise<void> {
    this.error = null
    this.refused = null
    try {
      this.answer = await this.#request('GET', signal)
    } catch (error) {
      this.#fail(error, signal)
      throw error
    }
  }

  @invoke(OperateState.Running, { onDone: OperateState.Ready, onError: OperateState.Failed })
  async control(signal: AbortSignal): Promise<void> {
    this.error = null
    this.refused = null
    try {
      this.answer = await this.#request('POST', signal)
    } catch (error) {
      this.#fail(error, signal)
      if (!this.refused) {
        // A refused control keeps the answer on the page, with its error.
        this.error = error instanceof Error ? error.message : 'The Kiln server did not answer'
        this.refused = OperateState.Ready
      }
      throw error
    }
  }

  /** A 401 or 403, no server, or a refused control: Failed goes on to its real state. */
  @always({
    from: OperateState.Failed,
    to: OperateState.OwnersOnly,
    guard: (m: OperateLoad) => m.refused === OperateState.OwnersOnly,
  })
  ownersOnly(): void {}

  @always({
    from: OperateState.Failed,
    to: OperateState.NoServer,
    guard: (m: OperateLoad) => m.refused === OperateState.NoServer,
  })
  noServer(): void {}

  @always({
    from: OperateState.Failed,
    to: OperateState.Ready,
    guard: (m: OperateLoad) => m.refused === OperateState.Ready,
  })
  refusedControl(): void {}
}

export const settledOf = (load: OperateLoad) =>
  !load.matches(OperateState.Loading) && !load.matches(OperateState.Running)
