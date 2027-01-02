import Service, { service } from '@ember/service'
import { tracked } from '@glimmer/tracking'
import { waitForPromise } from '@ember/test-waiters'
import type RouterService from '@ember/routing/router-service'
import type { GraphQLAnswer, Method, RestAnswer, RestOptions } from '@kiln/github'
import {
  DesktopHost,
  opensUrl,
  type Account,
  type DeviceSignInPort,
  type Host,
  type KilnBridge,
  type KilnHost,
} from '@kiln/host'
import { PointsLedger, type Clock } from '@kiln/stacks'
import type { LiveRecord, TeamHistory } from '@kiln/tracker'
import {
  GatewayHost,
  HOSTED_SERVER,
  IdbKeyStore,
  ListCache,
  SignIn,
  SignInState,
  TokenStore,
  WebHost,
} from '@kiln/web'
import { waitFor } from '@switchyard-ts/core'
// Machine reads are tracked, and each @invoke promise is a test waiter.
import '@switchyard-ts/ember'
import config from 'kiln/config/environment'
import { kilnHostOf } from 'kiln/kiln-host'
import type ClockService from 'kiln/services/clock'
import { memoryStorage, type default as PreferencesService } from 'kiln/services/preferences'
import type FlagsService from 'kiln/services/flags'
import type LiveryService from 'kiln/services/livery'
import type TeamHistoryService from 'kiln/services/team-history'
import type MetricsService from 'kiln/services/metrics'

/**
 * The demo of the site (`/kiln/demo/`). The page of the demo (`demo/main.ts`) gives it as
 * `window.kilnDemo`: a host with recorded answers, a clock that does not move, and the URLs of
 * the app and of the site. The demo has no sign-in and calls no network.
 */
export interface KilnDemo {
  host: Host
  clock: Clock
  /** The URL of the app, where the user signs in. */
  appUrl: string
  /** The URL of the page of the site. */
  siteUrl: string
  /** The values of the Benchdog flags in the demo, by flag key. A flag not in the list is off. */
  flags?: Readonly<Record<string, boolean>>
  /**
   * The cache of the last lists in the demo, in memory: the screen of board Loading B has one.
   * The other screens have none.
   */
  listCache?: ListCache
  /** The history of each team in the demo, by team key, for the forecast of a plan. */
  teams?: Readonly<Record<string, { history: TeamHistory; live: readonly LiveRecord[] }>>
}

/** The IndexedDB database of the cache of the last lists (board Loading B). */
const LIST_CACHE_DB = 'kiln-lists'

/** The states in which the sign-in has not decided yet. The page waits for them at the start. */
const DECIDING = [
  SignInState.Starting,
  SignInState.Opened,
  SignInState.Exchange,
  SignInState.Refresh,
] as const

/**
 * The host of this build (DEC-13): DesktopHost, WebHost or, in tests, FakeHost. Each call of the
 * app outside the page goes through it. The account is the one that the lists are for.
 */
export default class HostService extends Service {
  @service declare router: RouterService
  @service declare clock: ClockService
  @service declare preferences: PreferencesService
  @service declare flags: FlagsService
  @service declare livery: LiveryService
  @service('team-history') declare teamHistory: TeamHistoryService
  @service declare metrics: MetricsService

  @tracked host: Host | null = null
  /** The accounts of the host: the gh accounts on the desktop, the sign-in in the PWA (FR-2). */
  @tracked accounts: Account[] = []
  /** The login that the lists are for. */
  @tracked account: string | null = null
  /** The sign-in machine of the PWA (FR-3). The desktop has none. */
  @tracked signIn: SignIn | null = null
  /** True after Sign out: the sign-in screen links the page where the user revokes the app. */
  @tracked signedOut = false
  /** The demo of the site, or null in the app. */
  @tracked demo: KilnDemo | null = null
  /**
   * The cache of the last list of each account (board Loading B), sealed in IndexedDB, or null:
   * a test gives its own, and the demo keeps its lists in memory. In a host app there is no cache:
   * the sign-out of the host app does not tell Kiln, so a list would stay on the device.
   */
  listCache: ListCache | null = null
  /** The platform of the desktop window (`darwin`, `win32`, `linux`), or null in the PWA. */
  @tracked platform: string | null = null
  /** The host app, when Kiln runs inside one, or null. It has the sign-in, the theme and the title. */
  readonly app: KilnHost | null = kilnHostOf(this)

  /** The GitHub points of each account, from the `rateLimit` field of each answer (NFR-6). */
  #points = new PointsLedger()
  /** A new answer: the reads of the points render again. */
  @tracked private pointsAnswers = 0

  #web: WebHost | null = null
  #using: Promise<void> | null = null

  /** Starts Kiln on a host. The lists are for the first account of the host. */
  async use(host: Host): Promise<void> {
    const accounts = await host.accounts.list()
    this.host = host
    this.accounts = accounts
    this.account = accounts[0]?.login ?? null
    // The flags of the user from the Kiln server (FR-2). Kiln does not wait for them: a slow
    // server must not stop the start. With no server, the flags stay as they are.
    void waitForPromise(this.flags.loadFrom(host))
    // The team livery of the Kiln server (FR-7 of the three-pane PRD), also with no wait.
    void waitForPromise(this.livery.loadFrom(host))
  }

  /**
   * Starts the host of this build, once, and waits until the sign-in has decided. A test gives
   * its own host, with `use` or `startWeb`, so here a test starts nothing.
   */
  async start(): Promise<void> {
    if (this.app !== null) {
      if (this.host === null)
        await this.use(new GatewayHost(this.app, { origin: window.location.origin }))
      return
    }
    if (this.host === null && this.signIn === null && config.environment !== 'test') {
      // The demo of the site: the page of the demo gives its host, and no sign-in starts.
      if (window.kilnDemo !== undefined) return this.startDemo(window.kilnDemo)
      this.listCache ??= new ListCache(new IdbKeyStore(LIST_CACHE_DB))
      // The lists older than the limit go, also of an account that does not come back.
      void this.listCache.sweep(Date.now()).catch(() => undefined)
      // The desktop build: the preload script gives the page only `window.kiln` (NFR-1).
      if (window.kiln !== undefined) return this.startDesktop(window.kiln)
      this.signIn = this.#browserSignIn()
    }
    if (this.signIn !== null && this.#web === null)
      return this.startWeb(this.signIn, globalThis.fetch.bind(globalThis))
    await this.#decided()
  }

  /**
   * Starts the demo of the site on its host and its clock. The choices of the user stay in
   * memory: the app on the same origin keeps its own in `localStorage`.
   */
  async startDemo(demo: KilnDemo): Promise<void> {
    this.demo = demo
    this.listCache = demo.listCache ?? null
    this.flags.use(demo.flags ?? {})
    for (const [team, { history, live }] of Object.entries(demo.teams ?? {}))
      this.teamHistory.use(team, history, live)
    this.clock.use(demo.clock)
    this.preferences.use(memoryStorage())
    await this.use(demo.host)
  }

  /** Starts the desktop build on the bridge of the preload script: the accounts of gh (FR-2). */
  async startDesktop(bridge: KilnBridge): Promise<void> {
    this.platform = bridge.platform
    await this.use(new DesktopHost(bridge.invoke))
  }

  /**
   * Where the title bar of the desktop window keeps room for the window controls (Joinery
   * TitleBar `@controls`): at the start on macOS, in the overlay area on Windows and Linux. The
   * PWA has no title bar of its own.
   */
  get titleBarControls(): 'start' | 'overlay' | null {
    if (this.platform === null) return null
    return this.platform === 'darwin' ? 'start' : 'overlay'
  }

  /**
   * Lists the accounts of the host again, for example after `gh auth login`. When the list has
   * an account now, the page loads its list. Returns true when Kiln has an account.
   */
  async checkAccounts(): Promise<boolean> {
    const host = this.host
    if (host === null) return false
    const accounts = await host.accounts.list()
    // The lists of an account that left the host leave the device too (board Loading B).
    for (const gone of this.accounts.filter(a => !accounts.some(b => b.login === a.login)))
      await waitForPromise(this.#forgetLists(gone.login))
    this.accounts = accounts
    if (this.account === null || !accounts.some(a => a.login === this.account))
      this.account = accounts[0]?.login ?? null
    if (this.account !== null) this.#reload()
    return this.account !== null
  }

  /** Starts the PWA on this sign-in machine: WebHost calls GitHub with its user token. */
  async startWeb(signIn: SignIn, fetch: typeof globalThis.fetch): Promise<void> {
    this.signIn = signIn
    const trackerServer = config.APP['trackerServer']
    this.#web = new WebHost(
      signIn,
      fetch,
      typeof trackerServer === 'string' ? { trackerServer } : {},
    )
    signIn.subscribe(machine => this.#follow(machine))
    signIn.start()
    await this.#decided()
  }

  /** The device flow of the desktop host (FR-2, DEC-25), or null in the PWA. */
  get deviceSignIn(): DeviceSignInPort | null {
    return this.signIn === null ? (this.host?.deviceSignIn ?? null) : null
  }

  /** The account of the lists, when it signed in with the Kiln GitHub App (FR-2, FR-3). */
  get appAccount(): string | null {
    const current = this.accounts.find(account => account.login === this.account)
    return current?.source === 'app' ? current.login : null
  }

  /** A sign-in with the app on the desktop ended: the lists are for that account. */
  async signedInWithApp(account: Account): Promise<void> {
    this.signedOut = false
    this.#signedOutLogins.delete(account.login)
    this.account = account.login
    await this.checkAccounts()
  }

  /**
   * Deletes the tokens of the account of the app, and shows the revoke link when no account
   * stays (FR-2, FR-3). On the desktop the accounts of gh stay.
   */
  async signOut(): Promise<void> {
    this.signedOut = true
    this.metrics.stop()
    const device = this.deviceSignIn
    const account = this.appAccount
    // The last lists of the account leave the device (board Loading B).
    const login = account ?? this.signIn?.login ?? this.account
    if (login !== null) {
      this.#signedOutLogins.add(login)
      await waitForPromise(this.#forgetLists(login))
    }
    if (device !== null && account !== null)
      return waitForPromise(
        device.signOut(account).then(async () => {
          this.account = null
          if (!(await this.checkAccounts())) this.#reload()
        }),
      )
    await this.signIn?.signOut()
  }

  /** The logins that signed out in this session: a read that ends late keeps no list of them. */
  #signedOutLogins = new Set<string>()

  /** True when the account signed out in this session and did not sign in again. */
  isSignedOut(login: string): boolean {
    return this.#signedOutLogins.has(login)
  }

  /** Deletes the last lists of the account. A cache that fails does not stop the sign-out. */
  async #forgetLists(login: string): Promise<void> {
    try {
      await this.listCache?.forget(login)
    } catch {
      // IndexedDB is blocked or full: the lists stay sealed under the login.
    }
  }

  /**
   * True when the server or GitHub did not answer the refresh of the sign-in. The page shows the
   * text of no network, and Kiln tries again when the network comes back (FR-4).
   */
  get offline(): boolean {
    const signIn = this.signIn
    return signIn !== null && signIn.matches(SignInState.Failed) && signIn.offline
  }

  /** True when a refresh failed for a reason that can go away, so Try again can work. */
  get canRetry(): boolean {
    const signIn = this.signIn
    return signIn !== null && signIn.matches(SignInState.Failed) && signIn.retryable
  }

  /** The network came back, or the user clicked Try again: Kiln refreshes the sign-in again. */
  networkBack(): void {
    if (this.canRetry) this.signIn!.retry()
  }

  /** The route of the app before the move to GitHub, one time. */
  takeReturn(): string | null {
    const signIn = this.signIn
    if (signIn === null || !signIn.matches(SignInState.SignedIn)) return null
    const route = signIn.returnTo
    signIn.returnTo = null
    return route
  }

  /** True when Kiln has a host and an account, so it can read GitHub. */
  get ready(): boolean {
    return this.host !== null && this.account !== null
  }

  /**
   * The page where the user installs the Kiln GitHub App on a repo, or null (FR-9). Only the PWA
   * has it: the desktop reads each repo of the gh account.
   */
  installUrl = async (): Promise<string | null> => (await this.host?.installUrl?.()) ?? null

  /** True when Merge merges in the app: only the demo store does (Kiln plan WI-6, TP-9). */
  get merges(): boolean {
    return this.host?.capabilities().merge ?? false
  }

  /** True when a link opens in a browser in this build (NFR-1): see `opensUrl` of @kiln/host. */
  opensUrl = (url: string | null): boolean =>
    url !== null && this.host !== null && opensUrl(this.host.capabilities(), url)

  /**
   * One GraphQL call for the account of the lists. It records the points of the answer. The call
   * stops when the signal aborts (rebuild FR-9).
   */
  graphql = async (
    query: string,
    variables: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<GraphQLAnswer<unknown>> => {
    const { host, account } = this
    if (host === null || account === null) throw new Error('Kiln has no account yet')
    const answer = await host.github.graphql(
      query,
      variables,
      account,
      signal === undefined ? {} : { signal },
    )
    this.#points.record(account, answer.rateLimit, this.clock.clock.now())
    this.pointsAnswers++
    return answer
  }

  /** The GraphQL points that remain for the account, or null before its first answer (NFR-6). */
  get pointsLeft(): number | null {
    void this.pointsAnswers
    return this.account === null ? null : this.#points.remaining(this.account)
  }

  /** True when 100 points or less remain: the timers do not refresh (NFR-6). */
  get pointsLow(): boolean {
    void this.pointsAnswers
    return this.account !== null && this.#points.isLow(this.account)
  }

  /** One REST call for the account of the lists: the patches and the logs of the PR frame. */
  rest = (method: Method, path: string, options: RestOptions): Promise<RestAnswer<unknown>> => {
    const { host, account } = this
    if (host === null || account === null) throw new Error('Kiln has no account yet')
    return host.github.rest(method, path, options, account)
  }

  /**
   * WebHost after a sign-in; no host after a sign-out or a refused refresh. When the page shows
   * already, its models load again: the list of the account, or none.
   */
  #follow(machine: SignIn): void {
    if (machine.matches(SignInState.SignedIn) && this.#using === null) {
      this.signedOut = false
      if (machine.login !== null) this.#signedOutLogins.delete(machine.login)
      this.#using = waitForPromise(this.use(this.#web!).then(() => this.#reload()))
    } else if (machine.matches(SignInState.SignedOut) && this.#using !== null) {
      // A sign-out, or a refresh that the server refused: the lists of the account go.
      const gone = this.account
      if (gone !== null) void waitForPromise(this.#forgetLists(gone))
      this.#using = null
      this.host = null
      this.accounts = []
      this.account = null
      this.#reload()
    }
  }

  /** Loads the models of the page again. Before the first route, the start loads them. */
  #reload(): void {
    if (this.router.currentRouteName) this.router.refresh()
  }

  async #decided(): Promise<void> {
    if (this.signIn === null) return
    await waitFor(this.signIn, machine => !DECIDING.some(state => machine.matches(state)))
    await this.#using
  }

  /** The sign-in of the PWA in a browser: the hosted server, IndexedDB and sessionStorage. */
  #browserSignIn(): SignIn {
    return new SignIn({
      server: HOSTED_SERVER,
      redirectUri: new URL(config.rootURL, window.location.origin).href,
      fetch: globalThis.fetch.bind(globalThis),
      tokens: new TokenStore(new IdbKeyStore()),
      session: window.sessionStorage,
      clock: {
        now: () => Date.now(),
        setTimeout: (fn, ms) => window.setTimeout(fn, ms),
        clearTimeout: (id: number) => window.clearTimeout(id),
      },
      location: () => window.location.href,
      navigate: url => window.location.assign(url),
      replaceUrl: url => window.history.replaceState(window.history.state, '', url),
    })
  }
}

declare global {
  interface Window {
    /** The bridge of the preload script, only in the desktop build. */
    kiln?: KilnBridge
    /** The demo of the site, only in the page of the demo (`demo/main.ts`). */
    kilnDemo?: KilnDemo
  }
}

declare module '@ember/service' {
  interface Registry {
    host: HostService
  }
}
