// DesktopHost: the host of the Electron build (DEC-13, ADR-0002). The page has no Node.js and no
// token (NFR-1). Each call goes to the main process through the one function of the preload
// script, kiln.invoke(channel, payload). The main process checks the channel and the sender, adds
// the token of the gh account, and answers with a Reply.
// https://github.com/electron/electron/blob/v45.6.1/docs/tutorial/ipc.md
import { GitHubError, GitHubErrorKind, type WireOf } from '@kiln/github'
import {
  DESKTOP,
  Unsupported,
  type Account,
  type Capabilities,
  type DeviceCode,
  type DeviceSignInPort,
  type Host,
} from './host.ts'
import type { ForemanPort } from './foreman.ts'
import { toWire } from './wire.ts'

/** The channels of the main process (NFR-1). Each other channel is refused, and logged. */
export const CHANNELS = [
  'accounts:list',
  'github:graphql',
  /** Stops the GraphQL call of an ID: an AbortSignal does not go through IPC (rebuild FR-9). */
  'github:abort',
  'github:rest',
  'auth:device-start',
  'auth:device-wait',
  'auth:device-cancel',
  'auth:sign-out',
  /** The interviews with Foreman (K-4). `foreman:next` is a long poll: IPC has no stream. */
  'foreman:open',
  'foreman:start',
  'foreman:next',
  'foreman:answer',
  'foreman:stop',
] as const
export type Channel = (typeof CHANNELS)[number]

/** A GitHubError, as data: an Error does not keep its fields through IPC, nor an enum its class. */
export interface ErrorData {
  kind: WireOf<typeof GitHubErrorKind>
  message: string
  status?: number
  type?: string
  resetAt?: string
}

/** The answer of the main process. It is null when the main process refuses the call. */
export type Reply<T = unknown> = { ok: true; value: T } | { ok: false; error: ErrorData }

/** `window.kiln.invoke` of the preload script. */
export type Invoke = (channel: Channel, payload: object) => Promise<unknown>

/** What the preload script puts on `window.kiln`: one function, and the platform of the window. */
export interface KilnBridge {
  invoke: Invoke
  /** `process.platform` of the main process: `darwin` keeps room for the traffic lights. */
  platform: string
}

const errorKindValue = (kind: GitHubErrorKind) => kind.value as WireOf<typeof GitHubErrorKind>

/** An error of the main process as data, for the reply. */
export function errorData(error: unknown): ErrorData {
  if (!(error instanceof GitHubError))
    return { kind: 'http', message: error instanceof Error ? error.message : String(error) }
  const data: ErrorData = { kind: errorKindValue(error.kind), message: error.message }
  if (error.status !== undefined) data.status = error.status
  if (error.type !== undefined) data.type = error.type
  if (error.resetAt !== undefined) data.resetAt = error.resetAt
  return data
}

const isReply = (value: unknown): value is Reply =>
  typeof value === 'object' && value !== null && typeof (value as Reply).ok === 'boolean'

export class DesktopHost implements Host {
  readonly #invoke: Invoke
  /** The count of the calls that can stop: each one gets its own ID. */
  #calls = 0

  constructor(invoke: Invoke) {
    this.#invoke = invoke
  }

  capabilities(): Capabilities {
    return DESKTOP
  }

  accounts = {
    list: (): Promise<Account[]> => this.#call('accounts:list', {}),
  }

  github: Host['github'] = {
    graphql: (query, variables, account, options = {}) => {
      const { signal } = options
      if (signal === undefined) return this.#call('github:graphql', { query, variables, account })
      return this.#stoppable(signal, id =>
        this.#call('github:graphql', { query, variables, account, id }),
      )
    },
    rest: (method, path, options, account) =>
      this.#call('github:rest', { method, path, options, account }),
  }

  operations: Host['operations'] = {
    restack: () => Promise.reject(new Unsupported('Restack comes with the writes of WI-6')),
  }

  /** The sign-in with the Kiln GitHub App (FR-2, DEC-25). The main process keeps the tokens. */
  deviceSignIn: DeviceSignInPort = {
    start: (): Promise<DeviceCode> => this.#call('auth:device-start', {}),
    wait: (): Promise<Account> => this.#call('auth:device-wait', {}),
    cancel: async () => void (await this.#call('auth:device-cancel', {})),
    signOut: async account => void (await this.#call('auth:sign-out', { account })),
  }

  /** The interviews with Foreman (K-4). The agent runs in the main process. */
  foreman: ForemanPort = {
    open: like => this.#call('foreman:open', like === undefined ? {} : { like }),
    start: (id, input) => this.#call('foreman:start', { id, input }),
    next: id => this.#call('foreman:next', { id }),
    answer: (id, toolCall, approved) => this.#call('foreman:answer', { id, toolCall, approved }),
    stop: id => this.#call('foreman:stop', { id }),
  }

  /**
   * A call that stops when its signal aborts. The page rejects at once, and tells the main
   * process to stop the request of the call ID. A reply that comes later goes nowhere.
   */
  async #stoppable<T>(signal: AbortSignal, call: (id: string) => Promise<T>): Promise<T> {
    signal.throwIfAborted()
    const id = `call-${++this.#calls}`
    let onAbort = () => {}
    const stopped = new Promise<never>((_resolve, reject) => {
      onAbort = () => {
        void this.#invoke('github:abort', { id })
        reject(signal.reason)
      }
      signal.addEventListener('abort', onAbort, { once: true })
    })
    try {
      return await Promise.race([call(id), stopped])
    } finally {
      signal.removeEventListener('abort', onAbort)
    }
  }

  async #call<T>(channel: Channel, payload: object): Promise<T> {
    const reply = await this.#invoke(channel, toWire(payload) as object)
    if (!isReply(reply))
      throw new GitHubError(GitHubErrorKind.Http, `The desktop app refused the call ${channel}`)
    if (reply.ok) return reply.value as T
    const { kind, message, ...details } = reply.error
    throw new GitHubError(GitHubErrorKind.valueFor(kind) ?? GitHubErrorKind.Http, message, details)
  }
}
