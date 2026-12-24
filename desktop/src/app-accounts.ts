// The accounts that signed in with the Kiln GitHub App on the desktop (FR-2, DEC-25, ADR-0005).
// The tokens stay in the main process (NFR-1). On the disk they are one file, sealed with
// safeStorage of Electron: the key is in the Keychain, DPAPI or the secret store of Linux. With
// no secret store, Kiln keeps them in memory only and writes nothing.
// https://github.com/electron/electron/blob/v45.6.1/docs/api/safe-storage.md
//
// A refresh needs the client secret: refreshToken of @octokit/oauth-methods 6.0.5 always sends
// client_secret. A desktop app cannot keep a secret, so the refresh goes through the auth
// worker, POST /auth/refresh, as in the PWA. The worker answers only an allowed origin, so the
// main process sends the origin of the app, kiln://app.
import { GitHubError, GitHubErrorKind } from '@kiln/github'
import type { Account } from '@kiln/host'
import { APP_ORIGIN } from './app.ts'
import type { AppToken } from './device-flow.ts'

/** safeStorage of Electron, in the form that the tests can fake. */
export interface Vault {
  /** False when the system has no secret store. */
  available(): Promise<boolean>
  encrypt(text: string): Promise<Uint8Array>
  /** `reEncrypt` is true when the system has a new key: the file is sealed again. */
  decrypt(bytes: Uint8Array): Promise<{ text: string; reEncrypt: boolean }>
}

/** The one file of the sealed accounts, in the user data folder of the app. */
export interface VaultFile {
  /** The bytes of the file, or null when there is no file. */
  read(): Promise<Uint8Array | null>
  write(bytes: Uint8Array): Promise<void>
}

export interface AppAccountsDeps {
  vault: Vault
  file: VaultFile
  fetch: typeof globalThis.fetch
  /** The auth worker (FR-29): the hosted server, or the server of a team. */
  server: string
  now: () => number
  log: (line: string) => void
}

interface Stored extends AppToken {
  login: string
}

/** A refresh starts this long before the token expires. */
const MARGIN_MS = 60_000

/** The answer of POST /auth/refresh of the worker (worker/src/routes.ts). */
interface Refreshed {
  accessToken: string
  expiresIn: number | null
  refreshToken: string | null
  refreshTokenExpiresIn: number | null
}

const isRefreshed = (data: unknown): data is Refreshed =>
  typeof data === 'object' && data !== null && typeof (data as Refreshed).accessToken === 'string'

const expiry = (now: number, seconds: number | null) =>
  seconds === null ? null : new Date(now + seconds * 1000).toISOString()

const tokenOf = (data: Refreshed, now: number): AppToken => ({
  token: data.accessToken,
  refreshToken: data.refreshToken,
  expiresAt: expiry(now, data.expiresIn),
  refreshTokenExpiresAt: expiry(now, data.refreshTokenExpiresIn),
})

export class AppAccounts {
  readonly #deps: AppAccountsDeps
  #stored: Promise<Stored[]> | null = null
  readonly #refreshing = new Map<string, Promise<string>>()
  /**
   * The last change of the accounts. The changes run in order, so two refreshes at the same time
   * both keep their tokens, in the memory and on the disk.
   */
  #changing: Promise<void> = Promise.resolve()

  constructor(deps: AppAccountsDeps) {
    this.#deps = deps
  }

  async list(): Promise<Account[]> {
    return (await this.#load()).map(({ login }) => ({ login, source: 'app' }))
  }

  /** Keeps the tokens of a new sign-in. A login that signs in again keeps its place. */
  async add(login: string, token: AppToken): Promise<void> {
    const entry = { login, ...token }
    await this.#change(stored =>
      stored.some(other => other.login === login)
        ? stored.map(other => (other.login === login ? entry : other))
        : [...stored, entry],
    )
  }

  /** Sign out: Kiln forgets the tokens of the login. */
  async remove(login: string): Promise<void> {
    await this.#change(stored => stored.filter(entry => entry.login !== login))
  }

  /** The token of the login. A token that expires within a minute is refreshed first. */
  async token(login: string): Promise<string> {
    const entry = (await this.#load()).find(stored => stored.login === login)
    if (entry === undefined)
      throw new GitHubError(GitHubErrorKind.Auth, `Kiln has no sign-in for ${login}`)
    if (entry.expiresAt === null || Date.parse(entry.expiresAt) - MARGIN_MS > this.#deps.now())
      return entry.token
    let refresh = this.#refreshing.get(login)
    if (refresh === undefined) {
      refresh = this.#refresh(entry).finally(() => this.#refreshing.delete(login))
      this.#refreshing.set(login, refresh)
    }
    return refresh
  }

  /** Forgets the login: only a new sign-in gives it a token again. */
  async #end(login: string): Promise<GitHubError> {
    await this.remove(login)
    return new GitHubError(GitHubErrorKind.Auth, `The sign-in of ${login} ended. Sign in again.`)
  }

  async #refresh(entry: Stored): Promise<string> {
    if (entry.refreshToken === null) throw await this.#end(entry.login)
    const res = await this.#askServer(entry.refreshToken)
    // The worker answers 401 when GitHub refuses the refresh token.
    if (res.status === 401) throw await this.#end(entry.login)
    const data: unknown = await res.json().catch(() => null)
    if (!res.ok || !isRefreshed(data))
      throw new GitHubError(
        GitHubErrorKind.Http,
        `The server answered HTTP ${res.status} to the refresh`,
      )
    const next: Stored = { login: entry.login, ...tokenOf(data, this.#deps.now()) }
    await this.#change(stored => stored.map(other => (other.login === entry.login ? next : other)))
    return next.token
  }

  async #askServer(refreshToken: string): Promise<Response> {
    try {
      return await this.#deps.fetch(`${this.#deps.server.replace(/\/+$/, '')}/auth/refresh`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          origin: APP_ORIGIN,
        },
        body: JSON.stringify({ refreshToken }),
      })
    } catch {
      throw new GitHubError(
        GitHubErrorKind.Network,
        'Kiln could not reach the server to refresh the sign-in',
      )
    }
  }

  #load(): Promise<Stored[]> {
    return (this.#stored ??= this.#read())
  }

  async #read(): Promise<Stored[]> {
    const { vault, file, log } = this.#deps
    const bytes = await file.read()
    if (bytes === null || !(await vault.available())) return []
    let opened: { text: string; reEncrypt: boolean }
    let stored: Stored[]
    try {
      opened = await vault.decrypt(bytes)
      stored = JSON.parse(opened.text) as Stored[]
    } catch {
      log('Kiln could not open the saved sign-in of the app: sign in again')
      return []
    }
    if (opened.reEncrypt) await this.#sealAgain(opened.text)
    return stored
  }

  /** The old file still opens, so a write that fails keeps the sign-ins. */
  async #sealAgain(text: string): Promise<void> {
    const { vault, file, log } = this.#deps
    try {
      await file.write(await vault.encrypt(text))
    } catch {
      log('Kiln could not seal the saved sign-in of the app again')
    }
  }

  #change(edit: (stored: Stored[]) => Stored[]): Promise<void> {
    const change = this.#changing.then(async () => {
      const stored = edit(await this.#load())
      this.#stored = Promise.resolve(stored)
      await this.#write(stored)
    })
    this.#changing = change.catch(() => {})
    return change
  }

  async #write(stored: Stored[]): Promise<void> {
    const { vault, file, log } = this.#deps
    if (!(await vault.available())) {
      log('Kiln keeps the sign-in of the app in memory only: the system has no secret store')
      return
    }
    await file.write(await vault.encrypt(JSON.stringify(stored)))
  }
}
