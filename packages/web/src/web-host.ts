// WebHost: the host of the PWA (DEC-13, ADR-0002). It calls api.github.com from the browser with
// the user token of the sign-in (FR-3). The PWA has one account for each sign-in, and no restack,
// no Claude panel and no MCP endpoint (FR-1).
import {
  createGitHubClient,
  defineValue,
  GitHubError,
  readValue,
  text,
  type GitHubClient,
  GitHubErrorKind,
} from '@kiln/github'
import {
  DISCONNECT_PATH,
  PWA,
  removePath,
  Unsupported,
  type Account,
  type Capabilities,
  type ConnectionsPort,
  type Host,
  type KilnServerAnswer,
  type KilnServerPort,
  type TrackerPort,
} from '@kiln/host'
import { checkServer, serverUrl } from './server.ts'
import { teamPort, type OpenRoom } from './team-port.ts'

/** The part of the answer of POST /session of the Kiln server that Kiln reads. */
const SessionValue = defineValue<{ session: string }>('kiln-session', { session: text() })

/** What WebHost reads from the sign-in: the SignIn machine in the app. */
export interface WebSession {
  readonly token: string | null
  readonly login: string | null
  /** The URL of the server of the sign-in. */
  readonly server?: string
}

export class WebHost implements Host {
  readonly #session: WebSession
  readonly #client: GitHubClient
  readonly #fetch: typeof globalThis.fetch
  #installUrl: Promise<string | null> | null = null

  constructor(
    session: WebSession,
    fetch: typeof globalThis.fetch,
    options: {
      trackerServer?: string
      /** Opens a team room. The default opens it with Dovetail. */
      openRoom?: OpenRoom
    } = {},
  ) {
    this.#session = session
    this.#fetch = fetch
    this.#client = createGitHubClient({ fetch, token: () => session.token ?? '' })
    if (options.trackerServer) {
      const base = serverUrl(options.trackerServer)
      this.kilnServer = this.#kilnServer(base)
      this.connections = this.#connections(this.kilnServer)
      this.tracker = teamPort(
        this.kilnServer,
        () => ({
          url: `${base.replace(/^https:/, 'wss:')}/dovetail/ws`,
          login: session.login ?? '',
          token: () => this.#sessionToken(),
          keepUnsent: true,
        }),
        options.openRoom,
      )
    }
  }

  /** The Kiln server of the tracker (WI-4), when the build has one. */
  kilnServer?: KilnServerPort

  /** The team room of the tracker (WI-13), when the build has a Kiln server. */
  tracker?: TrackerPort

  /** The writes of the Connections settings, when the build has a Kiln server. */
  connections?: ConnectionsPort

  /**
   * A remove and a disconnect send the GitHub token of the sign-in in the body, over the session.
   * The server checks the token with GitHub: it is the token of the user of the session, and the
   * user may remove the install. A disconnect deletes the grant of this token. The server keeps no
   * token.
   */
  #connections(server: KilnServerPort): ConnectionsPort {
    const body = () => ({ token: this.#session.token ?? '' })
    return {
      remove: id => server.request('POST', removePath(id), body()),
      disconnect: () => server.request('POST', DISCONNECT_PATH, body()),
    }
  }

  /** The session token of the Kiln server, or null when the server refuses the sign-in. */
  #sessionToken: () => Promise<string | null> = async () => null

  /**
   * POST /session with the GitHub token of the sign-in, then each request with the session. The
   * session lasts one day, so a 401 gets a new session once.
   */
  #kilnServer(base: string): KilnServerPort {
    let session: Promise<string | KilnServerAnswer> | null = null
    const answerOf = async (response: Response): Promise<KilnServerAnswer> => ({
      status: response.status,
      body: await response.json().catch(() => null),
    })
    const start = async (): Promise<string | KilnServerAnswer> => {
      const response = await this.#fetch(`${base}/session`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ token: this.#session.token ?? '' }),
      })
      const answer = await answerOf(response)
      if (!response.ok) return answer
      try {
        return readValue(SessionValue, answer.body).value.session
      } catch {
        return { status: 502, body: { error: 'Kiln cannot read the session of the Kiln server' } }
      }
    }
    const send = async (
      method: string,
      path: string,
      body: unknown,
      again: boolean,
    ): Promise<KilnServerAnswer> => {
      // A start that throws (no network) is not kept, so the next request tries again.
      session ??= start().catch(error => {
        session = null
        throw error
      })
      const current = await session
      if (typeof current !== 'string') {
        session = null
        return current
      }
      const response = await this.#fetch(`${base}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${current}`,
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      if (response.status === 401 && again) {
        session = null
        return send(method, path, body, false)
      }
      return answerOf(response)
    }
    this.#sessionToken = async () => {
      session ??= start()
      const current = await session.catch(() => null)
      if (typeof current === 'string') return current
      session = null
      return null
    }
    return { request: (method, path, body) => send(method, path, body, true) }
  }

  /**
   * The public page of the app, from its slug in GET /health of the server. The page has the
   * Install button. In the example \`integration\` of @octokit/openapi 24.0.0, the slug
   * \`octoapp\` has the page https://github.com/apps/octoapp. A failed read is read again later.
   */
  installUrl(): Promise<string | null> {
    const server = this.#session.server
    if (server === undefined) return Promise.resolve(null)
    this.#installUrl ??= checkServer(server, this.#fetch).then(
      health => `https://github.com/apps/${encodeURIComponent(health.app.slug)}`,
      () => {
        this.#installUrl = null
        return null
      },
    )
    return this.#installUrl
  }

  capabilities(): Capabilities {
    return PWA
  }

  accounts = {
    list: async (): Promise<Account[]> => {
      const { login, token } = this.#session
      return login === null || token === null ? [] : [{ login, source: 'app' }]
    },
  }

  github: Host['github'] = {
    graphql: async (query, variables, account, options) => {
      this.#check(account)
      return this.#client.graphql(query, variables, options)
    },
    rest: async (method, path, options, account) => {
      this.#check(account)
      return this.#client.rest(method, path, options)
    },
  }

  operations: Host['operations'] = {
    restack: () => Promise.reject(new Unsupported('Restack works in the Kiln desktop app')),
  }

  /** A call needs the sign-in, and only for its account. */
  #check(account: string): void {
    const { login, token } = this.#session
    if (login === null || token === null)
      throw new GitHubError(GitHubErrorKind.Auth, 'Kiln is not signed in')
    if (account !== login)
      throw new GitHubError(GitHubErrorKind.Auth, `The PWA has only the account ${login}`)
  }
}
