// The Connections settings: the installs of the Kiln GitHub App that the user can see, and the
// flow of a remove (load, confirm, remove, error, done) in one Switchyard statechart. It is in a
// package, because the app compiles legacy decorators and Switchyard needs the TC39 decorators.
import { always, invoke, Machine, State, transition } from '@switchyard-ts/core'
import {
  connectionsOf,
  defineValue,
  readInstallations,
  readRepositoryCount,
  readValue,
  REST,
  bool,
  text,
  type Connection,
  type InstallationWire,
  type Method,
  type RestAnswer,
} from '@kiln/github'
import type { Host, KilnServerAnswer } from './host.ts'

/** GET of the Kiln server: what the server can do for the Connections settings. */
export const CONNECTIONS_PATH = '/github/connections'
/** POST of the Kiln server: removes one install of the Kiln GitHub App. */
export const removePath = (installationId: number) =>
  `/github/installations/${installationId}/remove`
/** POST of the Kiln server: deletes the grant of the user, so Kiln cannot act for the user. */
export const DISCONNECT_PATH = '/github/disconnect'

/** The states of the Connections settings. */
export class ConnectionsState extends State {
  declare private readonly brand: never
  /** Nothing is open yet. */
  static Idle = ConnectionsState.of('idle')
  /** The read of the installs, of the counts and of what the server can do. */
  static Loading = ConnectionsState.of('loading')
  /** The page shows the connections. */
  static Ready = ConnectionsState.of('ready')
  /** The confirm dialog names the account and says what stops working. */
  static Confirming = ConnectionsState.of('confirming')
  /** The Kiln server removes the install, or deletes the grant. */
  static Removing = ConnectionsState.of('removing')
  /** The server refused the remove, or did not answer: the dialog shows the error. */
  static RemoveFailed = ConnectionsState.of('removeFailed')
  /** A remove ended. The page shows the connections with a note of the remove. */
  static Done = ConnectionsState.of('done')
  /** Kiln has no grant now. The app signs out. */
  static Disconnected = ConnectionsState.of('disconnected')
  /** The read of the installs failed. */
  static Failed = ConnectionsState.of('failed')
}

/** What a confirm removes: one connection, or the grant of Kiln (Disconnect). */
export type ConnectionTarget = { kind: 'remove'; connection: Connection } | { kind: 'disconnect' }

/**
 * What the Kiln server can do: `none` with no server, `failed` when it did not answer, and
 * `read-only` when this host has no port for the writes (Kiln in a host app).
 */
export interface ConnectionAbilities {
  server: 'ok' | 'none' | 'failed' | 'read-only'
  /** The server has the private key of the app. */
  remove: boolean
  /** The server has the client ID and the client secret of the app. */
  disconnect: boolean
}

const AbilitiesValue = defineValue<{ remove: boolean; disconnect: boolean }>(
  'connection-abilities',
  { remove: bool(), disconnect: bool() },
)

const ErrorValue = defineValue<{ error: string }>('connection-error', { error: text() })

const errorOf = ({ status, body }: KilnServerAnswer): string => {
  try {
    return readValue(ErrorValue, body).value.error
  } catch {
    return `The Kiln server answered ${status}`
  }
}

/** GitHub gives 100 installs on a page. Kiln reads 10 pages at most. */
const MAX_PAGES = 10

export interface ConnectionsDeps {
  /** One REST call to GitHub for the account of the lists. */
  rest: (method: Method, path: string) => Promise<RestAnswer<unknown>>
  host: () => Host | null
}

/** The flow of the Connections settings. Only one remove runs at a time. */
export class ConnectionsFlow extends Machine<ConnectionsState> {
  static override strict = true

  connections: Connection[] = []
  /** The count of the installs that Kiln could not read. */
  dropped = 0
  abilities: ConnectionAbilities = { server: 'none', remove: false, disconnect: false }
  /** What the confirm removes, from the ask to the end of the remove. */
  target: ConnectionTarget | null = null
  /** What the last remove removed. */
  done: ConnectionTarget | null = null
  /** The error of the load, or of the last remove. */
  error: string | null = null

  readonly #deps: ConnectionsDeps

  constructor(deps: ConnectionsDeps) {
    super()
    this.#deps = deps
  }

  @transition({
    from: [
      ConnectionsState.Idle,
      ConnectionsState.Ready,
      ConnectionsState.Done,
      ConnectionsState.Failed,
      ConnectionsState.Disconnected,
    ],
    to: ConnectionsState.Loading,
  })
  open(): void {
    this.done = null
  }

  @transition({
    from: [ConnectionsState.Ready, ConnectionsState.Done],
    to: ConnectionsState.Confirming,
  })
  ask(target: ConnectionTarget): void {
    this.target = target
    this.done = null
    this.error = null
  }

  @transition({
    from: [ConnectionsState.Confirming, ConnectionsState.RemoveFailed],
    to: ConnectionsState.Ready,
  })
  cancel(): void {
    this.target = null
    this.error = null
  }

  @transition({
    from: [ConnectionsState.Confirming, ConnectionsState.RemoveFailed],
    to: ConnectionsState.Removing,
  })
  confirm(): void {
    this.error = null
  }

  @invoke(ConnectionsState.Loading, {
    onDone: ConnectionsState.Ready,
    onError: ConnectionsState.Failed,
  })
  async load(signal: AbortSignal): Promise<void> {
    this.error = null
    try {
      const installs = await this.#installs()
      const counts = await this.#counts(installs)
      const abilities = await this.#abilities()
      if (signal.aborted) return
      this.connections = connectionsOf(installs, counts)
      this.abilities = abilities
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error)
      throw error
    }
  }

  @invoke(ConnectionsState.Removing, {
    onDone: ConnectionsState.Done,
    onError: ConnectionsState.RemoveFailed,
  })
  async remove(): Promise<void> {
    const target = this.target
    const port = this.#deps.host()?.connections
    if (target === null || !port) {
      this.error = 'This build of Kiln cannot remove a connection.'
      throw new Error(this.error)
    }
    const answer = await (
      target.kind === 'remove' ? port.remove(target.connection.id) : port.disconnect()
    ).catch(() => ({ status: 0, body: null }))
    if (answer.status !== 200) {
      this.error = answer.status === 0 ? 'The Kiln server did not answer.' : errorOf(answer)
      throw new Error(this.error)
    }
    if (target.kind === 'remove')
      this.connections = this.connections.filter(c => c.id !== target.connection.id)
    this.done = target
    this.target = null
  }

  /** After a disconnect, Kiln has no grant: Done goes on to Disconnected. */
  @always({
    from: ConnectionsState.Done,
    to: ConnectionsState.Disconnected,
    guard: (m: ConnectionsFlow) => m.done?.kind === 'disconnect',
  })
  disconnected(): void {}

  async #installs(): Promise<InstallationWire[]> {
    const all: InstallationWire[] = []
    this.dropped = 0
    for (let page = 1; page <= MAX_PAGES; page++) {
      const answer = await this.#deps.rest(
        REST.userInstallations.method,
        REST.userInstallations.path(page),
      )
      const { installations, dropped } = readInstallations(answer.data)
      const total = (answer.data as { total_count: number }).total_count
      all.push(...installations)
      this.dropped += dropped
      if (installations.length + dropped < 100 || all.length + this.dropped >= total) break
    }
    return all
  }

  /** The count of each install of selected repositories. A count that fails stays unknown. */
  async #counts(installs: readonly InstallationWire[]): Promise<Map<number, number>> {
    const selected = installs.filter(i => i.repository_selection !== 'all')
    const counts = await Promise.all(
      selected.map(async ({ id }) => {
        try {
          const path = REST.installationRepositories.path(id)
          const answer = await this.#deps.rest(REST.installationRepositories.method, path)
          return [id, readRepositoryCount(answer.data)] as const
        } catch {
          return null
        }
      }),
    )
    return new Map(counts.filter(c => c !== null))
  }

  async #abilities(): Promise<ConnectionAbilities> {
    const host = this.#deps.host()
    const server = host?.kilnServer
    if (!server) return { server: 'none', remove: false, disconnect: false }
    if (!host.connections) return { server: 'read-only', remove: false, disconnect: false }
    try {
      const answer = await server.request('GET', CONNECTIONS_PATH)
      if (answer.status !== 200) throw new Error(errorOf(answer))
      const { remove, disconnect } = readValue(AbilitiesValue, answer.body).value
      return { server: 'ok', remove, disconnect }
    } catch {
      return { server: 'failed', remove: false, disconnect: false }
    }
  }
}

/** True when no read and no remove runs. */
export const settledConnections = (flow: ConnectionsFlow) =>
  !flow.matches(ConnectionsState.Loading) && !flow.matches(ConnectionsState.Removing)
