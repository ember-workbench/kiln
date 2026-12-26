// The load of the PR frame (rebuild plan FR-9): a Switchyard machine. One read of one pull
// request runs in an invoke with an AbortSignal, so a new open stops the old read, not only its
// result. The states are those of the figure "States of the PR frame load" of the plan.
import { always, invoke, Machine, State, transition } from '@switchyard-ts/core'
import { CannotRead } from './load.ts'
import type { PrFrame } from './model.ts'

/** The pull request of the route: `#/pr/<owner>/<repo>/<number>/<tab>` (DEC-22). */
export interface PrRef {
  owner: string
  repo: string
  number: number
}

/** One read: the pull request, and the account that reads it (FR-25). */
export interface PrRequest {
  ref: PrRef
  account: string | null
}

export class PrLoadState extends State {
  declare private readonly brand: never
  /** No pull request is open. */
  static Empty = PrLoadState.of('empty')
  /** One read of one pull request. */
  static Loading = PrLoadState.of('loading')
  /** The frame shows the pull request. */
  static Shown = PrLoadState.of('shown')
  /** GitHub answered NOT_FOUND: the account cannot read the pull request. */
  static CannotRead = PrLoadState.of('cannotRead')
  /** Another error. The frame shows it, with Retry. */
  static Failed = PrLoadState.of('failed')
}

export interface PrLoadDeps<O> {
  /** Reads the pull request. The read stops when the signal aborts. */
  read(request: PrRequest, signal: AbortSignal): Promise<PrFrame>
  /** What the frame offers when the account cannot read the pull request. */
  offers(request: PrRequest, signal: AbortSignal): Promise<O>
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

export class PrLoad<O = unknown> extends Machine<PrLoadState> {
  /** The read of the last open, or null. */
  request: PrRequest | null = null
  /** The last pull request that Kiln read. It stays on the screen while Kiln reads another one. */
  frame: PrFrame | null = null
  /** What the frame offers, in CannotRead. */
  offers: O | null = null
  /** The message of the read that failed, in Failed. */
  error: string | null = null
  /** The last read failed because the account cannot read the pull request. */
  cannotRead = false

  readonly #deps: PrLoadDeps<O>

  constructor(deps: PrLoadDeps<O>) {
    super()
    this.#deps = deps
  }

  /** Reads a pull request. From Loading, the old read stops: the state is entered again. */
  @transition({ to: PrLoadState.Loading })
  open(request: PrRequest): void {
    this.request = request
  }

  /** Reads the pull request of the frame again. The frame stays until the answer. */
  @transition({ from: PrLoadState.Shown, to: PrLoadState.Loading })
  refresh(): void {}

  /** Reads the pull request again after an error. */
  @transition({ from: PrLoadState.Failed, to: PrLoadState.Loading })
  retry(): void {}

  /** No pull request: after a sign-out, the frame of the old account goes. */
  @transition({ to: PrLoadState.Empty })
  clear(): void {
    this.request = null
    this.frame = null
    this.offers = null
    this.error = null
    this.cannotRead = false
  }

  @invoke(PrLoadState.Loading, { onDone: PrLoadState.Shown, onError: PrLoadState.Failed })
  async read(signal: AbortSignal): Promise<void> {
    const request = this.request
    if (request === null) throw new Error('Open a pull request first.')
    try {
      const frame = await this.#deps.read(request, signal)
      // A read can end after the stop, as a reply of the main process can.
      if (signal.aborted) throw signal.reason
      this.frame = frame
      this.offers = null
      this.error = null
      this.cannotRead = false
    } catch (error) {
      if (signal.aborted) throw error
      this.frame = null
      this.cannotRead = error instanceof CannotRead
      const offers = this.cannotRead ? await this.#deps.offers(request, signal) : null
      // The read can stop while the offers load. Then another read owns the fields.
      if (signal.aborted) throw signal.reason
      this.offers = offers
      this.error = this.cannotRead ? null : messageOf(error)
      throw error
    }
  }

  /** NOT_FOUND is not an error to retry: the frame offers other accounts (FR-9, FR-25). */
  @always({
    from: PrLoadState.Failed,
    to: PrLoadState.CannotRead,
    guard: (m: PrLoad) => m.cannotRead,
  })
  notFound(): void {}
}
