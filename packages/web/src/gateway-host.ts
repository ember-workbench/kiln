// GatewayHost: the host of Kiln in a host app. The host app signs the person in, and its server is
// a gateway: it sends each call to the Kiln server or to GitHub with the token of the person. The
// page has no token, so Kiln has no sign-in here, and no write that sends a GitHub token.
import {
  createGitHubClient,
  defineValue,
  GitHubError,
  GitHubErrorKind,
  readValue,
  text,
} from '@kiln/github'
import {
  PWA,
  Unsupported,
  type Account,
  type Capabilities,
  type Host,
  type KilnHost,
  type KilnServerPort,
  type TrackerPort,
} from '@kiln/host'
import { teamPort, type OpenRoom } from './team-port.ts'

/** The part of the answer of POST /rooms/token of the Kiln server that Kiln reads (ADR 0015). */
const RoomTokenValue = defineValue<{ token: string }>('kiln-room-token', { token: text() })

export class GatewayHost implements Host {
  readonly #app: KilnHost
  readonly github: Host['github']
  readonly kilnServer: KilnServerPort
  readonly tracker: TrackerPort

  constructor(
    app: KilnHost,
    options: {
      /** The origin of the page. */
      origin: string
      /** Opens a team room. The default opens it with Dovetail. */
      openRoom?: OpenRoom
    },
  ) {
    this.#app = app
    const client = createGitHubClient({
      fetch: (url, init) => app.fetch(String(url), init),
      apiUrl: app.github,
    })
    this.github = {
      graphql: async (query, variables, account, callOptions) => {
        this.#check(account)
        return client.graphql(query, variables, callOptions)
      },
      rest: async (method, path, restOptions, account) => {
        this.#check(account)
        return client.rest(method, path, restOptions)
      },
    }
    this.kilnServer = {
      request: async (method, path, body) => {
        const response = await app.fetch(`${app.api}${path}`, {
          method,
          headers: {
            accept: 'application/json',
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        })
        return { status: response.status, body: await response.json().catch(() => null) }
      },
    }
    this.tracker = teamPort(
      this.kilnServer,
      () => ({
        url: `${options.origin.replace(/^http/, 'ws')}${app.api}/dovetail/ws`,
        login: app.login,
        token: () => this.#roomToken(),
      }),
      options.openRoom,
    )
  }

  /** A room token opens one connection, and it lives 60 seconds. So each connection gets its own. */
  async #roomToken(): Promise<string | null> {
    try {
      const { status, body } = await this.kilnServer.request('POST', '/rooms/token')
      return status === 200 ? readValue(RoomTokenValue, body).value.token : null
    } catch {
      return null
    }
  }

  capabilities(): Capabilities {
    return PWA
  }

  accounts = {
    list: async (): Promise<Account[]> => [{ login: this.#app.login, source: 'host' }],
  }

  installUrl = async (): Promise<string | null> => this.#app.installUrl ?? null

  operations: Host['operations'] = {
    restack: () => Promise.reject(new Unsupported('Restack works in the Kiln desktop app')),
  }

  #check(account: string): void {
    if (account !== this.#app.login)
      throw new GitHubError(GitHubErrorKind.Auth, `Kiln has only the account ${this.#app.login}`)
  }
}
