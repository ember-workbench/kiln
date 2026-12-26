import type { CallOptions, GraphQLAnswer, Method, RestOptions } from '@kiln/github'
import { transferMs, type NetworkProfile } from './network.ts'
import { DISCONNECT_PATH, removePath } from './connections.ts'
import { errorData, type Channel, type Invoke, type Reply } from './desktop-host.ts'
import type { ForemanPort } from './foreman.ts'
import type { TurnInput } from '@foreman-ts/core'
import {
  DESKTOP,
  Unsupported,
  type Account,
  type Capabilities,
  type ConnectionsPort,
  type DeviceCode,
  type DeviceSignInPort,
  type Host,
  type KilnServerAnswer,
  type KilnServerPort,
  type TeamSource,
  type TrackerPort,
} from './host.ts'

/** A REST answer of FakeHost: the data of the answer. */
type RestData = { data: unknown }

type Answer =
  | GraphQLAnswer<unknown>
  | RestData
  | Error
  | ((variables: Record<string, unknown>) => GraphQLAnswer<unknown> | RestData)

/** The wait of the device flow that runs now. */
interface Waiting {
  resolve: (account: Account) => void
  reject: (error: Error) => void
}

export interface FakeCall {
  kind: 'graphql' | 'rest'
  operation: string
  variables: Record<string, unknown>
  account: string
}

/** The network of a FakeHost: the profile, and the wait (a test gives its own). */
export interface FakeNetwork {
  profile: NetworkProfile
  wait?: (ms: number) => Promise<void>
}

/**
 * The host of the tests: recorded GitHub answers by operation name and account, and a list of
 * the calls. A call with no recorded answer fails, so a test never reaches the network.
 */
export class FakeHost implements Host {
  readonly calls: FakeCall[] = []
  /** The operation of each call that stopped because its signal aborted (rebuild FR-9). */
  readonly stopped: string[] = []
  readonly #capabilities: Capabilities
  readonly #accounts: Account[]
  readonly #answers = new Map<string, Answer>()

  readonly #network: FakeNetwork | null

  /** With `network`, each answer waits the time that it takes on that network (NFR-5). */
  constructor(
    options: {
      capabilities?: Capabilities
      accounts?: Account[]
      network?: FakeNetwork
      /** The interviews with Foreman, for example `foremanSessions` with a test agent. */
      foreman?: ForemanPort
    } = {},
  ) {
    this.#capabilities = options.capabilities ?? DESKTOP
    this.#accounts = [...(options.accounts ?? [])]
    this.#network = options.network ?? null
    if (this.#capabilities.build === 'desktop') this.deviceSignIn = this.#deviceSignIn()
    if (options.foreman) this.foreman = options.foreman
  }

  /** The code that `deviceSignIn.start` gives. */
  deviceCode: DeviceCode = {
    userCode: 'WDJB-MJHT',
    verificationUri: 'https://github.com/login/device',
    expiresAt: '2026-12-05T10:15:00.000Z',
  }

  /** The calls of the device flow: start, wait, cancel and `sign-out <login>`. */
  readonly deviceCalls: string[] = []

  /** The device flow of the desktop (FR-2, DEC-25). The PWA host has none. */
  deviceSignIn?: DeviceSignInPort

  /** The interviews with Foreman (K-4). A FakeHost has them only from its options. */
  foreman?: ForemanPort

  /** The page of the app, in a PWA test (FR-9). */
  installUrl?: () => Promise<string | null>

  /** The Kiln server of the tracker. A FakeHost has one after the first `serve`. */
  kilnServer?: KilnServerPort

  /** The team rooms of the tracker. A FakeHost has them after `withTeam`. */
  tracker?: TrackerPort

  /**
   * The writes of the Connections settings. A FakeHost has them after the first `serve`: each one
   * is a POST to the Kiln server, with no token.
   */
  connections?: ConnectionsPort

  /**
   * Opens this team source for the tracker (WI-13), or no team with null. `hold('openTeam')`
   * holds the open.
   */
  withTeam(team: TeamSource | null): this {
    this.tracker = {
      openTeam: async () => {
        await this.#heldGate('openTeam', {})
        return team
      },
    }
    return this
  }
  /** Each request to the Kiln server, as `METHOD /path`. */
  readonly serverCalls: string[] = []
  /** The JSON body of each request to the Kiln server that has one. */
  readonly serverBodies: unknown[] = []
  readonly #served = new Map<string, (body: unknown) => KilnServerAnswer>()

  /**
   * Records the answer of the Kiln server to one method and path: a status and a body, or a
   * function of the request body (the demo store of TP-9 keeps its writes so).
   */
  serve(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    status: number | ((body: unknown) => KilnServerAnswer),
    body?: unknown,
  ): this {
    this.#served.set(
      `${method} ${path}`,
      typeof status === 'function' ? status : () => ({ status, body }),
    )
    this.connections ??= {
      remove: id => this.kilnServer!.request('POST', removePath(id)),
      disconnect: () => this.kilnServer!.request('POST', DISCONNECT_PATH),
    }
    this.kilnServer ??= {
      request: async (m, p, body) => {
        const key = `${m} ${p}`
        this.serverCalls.push(key)
        if (body !== undefined) this.serverBodies.push(structuredClone(body))
        // `hold('GET /operate')` holds the request.
        await this.#heldGate(key, {})
        const answer = this.#served.get(key)
        if (!answer) throw new Error(`FakeHost has no answer for ${key}`)
        return structuredClone(answer(structuredClone(body)))
      },
    }
    return this
  }

  #waiting: Waiting | null = null

  /** The user approves the app on GitHub: the wait gives this account, and the list has it. */
  approveDevice(login: string): void {
    const account: Account = { login, source: 'app' }
    this.#accounts.push(account)
    this.#settle(waiting => waiting.resolve(account))
  }

  /** GitHub stops the sign-in, for example when the user denies the app. */
  failDevice(error: Error): void {
    this.#settle(waiting => waiting.reject(error))
  }

  #settle(how: (waiting: Waiting) => void): void {
    const waiting = this.#waiting
    this.#waiting = null
    if (waiting !== null) how(waiting)
  }

  #deviceSignIn(): DeviceSignInPort {
    return {
      start: async () => {
        this.deviceCalls.push('start')
        return { ...this.deviceCode }
      },
      // Not a test waiter: it waits for the user. The test calls approveDevice or failDevice.
      wait: () => {
        this.deviceCalls.push('wait')
        return new Promise<Account>((resolve, reject) => (this.#waiting = { resolve, reject }))
      },
      cancel: async () => {
        this.deviceCalls.push('cancel')
        this.failDevice(new Error('You cancelled the sign-in.'))
      },
      signOut: async login => {
        this.deviceCalls.push(`sign-out ${login}`)
        const index = this.#accounts.findIndex(a => a.login === login && a.source === 'app')
        if (index >= 0) this.#accounts.splice(index, 1)
      },
    }
  }

  readonly #holds: {
    operation: string
    when: (v: Record<string, unknown>) => boolean
    gate: Promise<void>
  }[] = []

  /**
   * Holds each call of the operation whose variables match, until the test calls the release:
   * a GraphQL operation, a request to the Kiln server (`GET /operate`) or `openTeam`.
   * A held call that stops still fails at once. It is not a test waiter: the test releases it, or
   * stops it (rebuild FR-9).
   */
  hold(
    operation: string,
    when: (variables: Record<string, unknown>) => boolean = () => true,
  ): () => void {
    let release: () => void = () => {}
    const gate = new Promise<void>(done => (release = done))
    const hold = { operation, when, gate }
    this.#holds.push(hold)
    return () => {
      this.#holds.splice(this.#holds.indexOf(hold), 1)
      release()
    }
  }

  /** Waits while the test holds this operation: a GraphQL operation, `METHOD /path` or openTeam. */
  async #heldGate(operation: string, variables: Record<string, unknown>): Promise<void> {
    const held = this.#holds.find(h => h.operation === operation && h.when(variables))
    if (held !== undefined) await held.gate
  }

  /** The GraphQL points that remain, when the host counts them down (`countPoints`). */
  #points: number | null = null

  /**
   * Counts the GraphQL points down from `start`: each answer with a rate limit then has one point
   * less, as GitHub counts them (NFR-6). The demo of the site uses it, so a refresh shows a change.
   */
  countPoints(start: number): this {
    this.#points = start
    return this
  }

  /** Records the answer of one operation, for one account or for each account. */
  respond(operation: string, answer: Answer, account = '*'): this {
    this.#answers.set(`${operation}|${account}`, answer)
    return this
  }

  capabilities(): Capabilities {
    return this.#capabilities
  }

  accounts = { list: async () => [...this.#accounts] }

  /** The user signs in to one more account, as `gh auth login` does. */
  addAccount(account: Account): void {
    this.#accounts.push(account)
  }

  github = {
    graphql: async <T>(
      query: string,
      variables: Record<string, unknown>,
      account: string,
      options: CallOptions = {},
    ) => {
      const operation = /\b(?:query|mutation)\s+(\w+)/.exec(query)?.[1] ?? 'anonymous'
      this.calls.push({ kind: 'graphql', operation, variables, account })
      const held = this.#holds.find(h => h.operation === operation && h.when(variables))
      return this.#stoppable(operation, options.signal, async () => {
        if (held !== undefined) await held.gate
        return this.#graphql<T>(operation, variables, account)
      })
    },
    rest: async <T>(method: Method, path: string, _options: unknown, account: string) => {
      const operation = `${method.value} ${path}`
      this.calls.push({ kind: 'rest', operation, variables: {}, account })
      const answer =
        this.#answers.get(`${operation}|${account}`) ?? this.#answers.get(`${operation}|*`)
      if (answer === undefined)
        throw new Error(`FakeHost: no answer for ${operation} (account ${account})`)
      if (answer instanceof Error) throw answer
      const value = (typeof answer === 'function' ? answer({}) : answer) as { data: T }
      await this.#transfer(value.data)
      return { status: 200, data: value.data }
    },
  }

  /** The recorded answer of a GraphQL call, after the wait of the network. */
  async #graphql<T>(
    operation: string,
    variables: Record<string, unknown>,
    account: string,
  ): Promise<GraphQLAnswer<T>> {
    const answer =
      this.#answers.get(`${operation}|${account}`) ?? this.#answers.get(`${operation}|*`)
    if (answer === undefined)
      throw new Error(`FakeHost: no answer for ${operation} (account ${account})`)
    if (answer instanceof Error) throw answer
    const recorded = (typeof answer === 'function' ? answer(variables) : answer) as GraphQLAnswer<T>
    const value =
      this.#points === null || !recorded.rateLimit
        ? recorded
        : { ...recorded, rateLimit: { ...recorded.rateLimit, remaining: --this.#points } }
    await this.#transfer(value)
    return value
  }

  /** Runs a call that stops when its signal aborts, as a call of the GitHub client does. */
  async #stoppable<T>(
    operation: string,
    signal: AbortSignal | undefined,
    run: () => Promise<T>,
  ): Promise<T> {
    if (signal === undefined) return run()
    const stop = () => {
      this.stopped.push(operation)
      return signal.reason as unknown
    }
    if (signal.aborted) throw stop()
    return Promise.race([
      run(),
      new Promise<never>((_, fail) =>
        signal.addEventListener('abort', () => fail(stop()), { once: true }),
      ),
    ])
  }

  /** Waits the time of the answer on the network of the host, if it has one. */
  async #transfer(body: unknown): Promise<void> {
    const network = this.#network
    if (network === null) return
    const wait = network.wait ?? (ms => new Promise<void>(done => setTimeout(done, ms)))
    await wait(transferMs(JSON.stringify(body).length, network.profile))
  }

  operations = {
    restack: async (repo: string, stack: number) => {
      if (!this.#capabilities.restack)
        throw new Unsupported('Restack works in the Kiln desktop app')
      return { id: `op-${repo}-${stack}`, kind: 'restack' as const, state: 'running' as const }
    },
  }
}

/**
 * The main process of the desktop on a host of the tests: `kiln.invoke` answers each channel
 * with a Reply, as the router of the main process does, and records the channels.
 */
export function fakeMainProcess(host: Host): { invoke: Invoke; channels: Channel[] } {
  const channels: Channel[] = []
  /** The GraphQL calls that can stop, by the ID of the page (rebuild FR-9). */
  const running = new Map<string, AbortController>()
  const graphql = async (p: {
    query: string
    variables: Record<string, unknown>
    account: string
    id?: string
  }) => {
    if (p.id === undefined) return host.github.graphql(p.query, p.variables, p.account)
    const stop = new AbortController()
    running.set(p.id, stop)
    try {
      return await host.github.graphql(p.query, p.variables, p.account, { signal: stop.signal })
    } finally {
      running.delete(p.id)
    }
  }
  const device = () => {
    if (host.deviceSignIn === undefined) throw new Unsupported('This host has no device flow')
    return host.deviceSignIn
  }
  const foreman = () => {
    if (host.foreman === undefined) throw new Unsupported('This host has no Foreman')
    return host.foreman
  }
  const calls: Record<Channel, (payload: never) => Promise<unknown>> = {
    'accounts:list': () => host.accounts.list(),
    'github:graphql': graphql,
    'github:abort': async (p: { id: string }) => {
      running.get(p.id)?.abort(new DOMException('The page stopped the call.', 'AbortError'))
      return null
    },
    'github:rest': (p: { method: Method; path: string; options: RestOptions; account: string }) =>
      host.github.rest(p.method, p.path, p.options, p.account),
    'auth:device-start': () => device().start(),
    'auth:device-wait': () => device().wait(),
    'auth:device-cancel': () => device().cancel(),
    'auth:sign-out': (p: { account: string }) => device().signOut(p.account),
    'foreman:open': (p: { like?: string }) => foreman().open(p.like),
    'foreman:start': (p: { id: string; input: TurnInput }) => foreman().start(p.id, p.input),
    'foreman:next': (p: { id: string }) => foreman().next(p.id),
    'foreman:answer': (p: { id: string; toolCall: string; approved: boolean }) =>
      foreman().answer(p.id, p.toolCall, p.approved),
    'foreman:stop': (p: { id: string }) => foreman().stop(p.id),
  }
  const invoke: Invoke = async (channel, payload): Promise<Reply> => {
    channels.push(channel)
    try {
      return { ok: true, value: await calls[channel](payload as never) }
    } catch (error) {
      return { ok: false, error: errorData(error) }
    }
  }
  return { invoke, channels }
}
