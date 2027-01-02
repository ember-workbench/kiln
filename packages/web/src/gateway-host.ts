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
const RoomTokenValue = defineValue<{ token: string; login: string }>('kiln-room-token', {
  token: text(),
  login: text(),
})

/** The tokens of the person go to these addresses, so they are only on the origin of the page. */
function pathOf(name: 'api' | 'github', path: string, origin: string): string {
  if (/^\/[^/\\]/.test(path) && new URL(path, origin).origin === origin) return path
  throw new Error(`The ${name} of kiln-host must be a path of the host app, for example /api/kiln.`)
}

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
    const api = pathOf('api', app.api, options.origin)
    // The page has no token, so the cache of the browser cannot tell two persons apart.
    const send: KilnHost['fetch'] = (url, init) => app.fetch(url, { ...init, cache: 'no-store' })
    const client = createGitHubClient({
      fetch: (url, init) => send(String(url), init),
      apiUrl: pathOf('github', app.github, options.origin),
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
        const response = await send(`${api}${path}`, {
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
        url: `${options.origin.replace(/^http/, 'ws')}${api}/dovetail/ws`,
        login: app.login,
        token: () => this.#roomToken(),
        // The sign-out of the host app does not tell Kiln: the next person would send the changes.
        keepUnsent: false,
      }),
      options.openRoom,
    )
  }

  /**
   * A room token opens one connection, and it lives 60 seconds. So each connection gets its own. A
   * token of a different person opens none: the session of the host app changed in another tab.
   */
  async #roomToken(): Promise<string | null> {
    try {
      const { status, body } = await this.kilnServer.request('POST', '/rooms/token')
      if (status !== 200) return null
      const { token, login } = readValue(RoomTokenValue, body).value
      return login.toLowerCase() === this.#app.login.toLowerCase() ? token : null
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
