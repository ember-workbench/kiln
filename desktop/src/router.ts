// The IPC router of the main process (NFR-1). The page sends each call through the one function
// of the preload script. The router answers only the channels of its allowlist, only from the
// top frame of the app, and only with a payload of the right shape. It ignores each other
// message and logs its channel. It adds the token of the account, so the page never holds one:
// the token of gh, or the token of the Kiln GitHub App after the device flow (DEC-25).
// https://github.com/electron/electron/blob/v45.6.1/docs/tutorial/security.md (items 17 and 20)
import {
  createGitHubClient,
  GitHubError,
  GitHubErrorKind,
  Method,
  type RestOptions,
} from '@kiln/github'
import {
  CHANNELS,
  errorData,
  type Account,
  type Channel,
  type ForemanPort,
  type Reply,
} from '@kiln/host'
import { APP_ORIGIN } from './app.ts'
import type { AppAccounts } from './app-accounts.ts'
import {
  pollForToken,
  requestDeviceCode,
  type DeviceFlowDeps,
  type PendingCode,
} from './device-flow.ts'
import type { GhAccounts } from './gh.ts'

/** The part of Electron's WebFrameMain that the check reads. */
export interface SenderFrame {
  readonly origin: string
  readonly parent: unknown
}

export interface RouterDeps {
  accounts: Pick<GhAccounts, 'list' | 'token'>
  /** The accounts that signed in with the Kiln GitHub App. */
  app: Pick<AppAccounts, 'list' | 'add' | 'remove' | 'token'>
  /** The device flow. With no client ID, the build cannot sign in with the app. */
  device: Omit<DeviceFlowDeps, 'fetch' | 'clientId'> & { clientId: string | null }
  fetch: typeof globalThis.fetch
  /** The interviews with Foreman (K-4). The main process fixes the command of the agent. */
  foreman: ForemanPort
  /** api.github.com. The smoke test gives the URL of its fake GitHub. */
  apiUrl?: string
  log: (line: string) => void
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

interface GraphQLCall {
  query: string
  variables: Record<string, unknown>
  account: string
  /** The ID of a call that the page can stop with github:abort (rebuild FR-9). */
  id?: string
}

/** The call as the page sends it: the method is the value of the Method enum (rebuild FR-7). */
interface RestCall {
  method: string
  path: string
  options: RestOptions
  account: string
}

const isGraphQLCall = (p: unknown): p is GraphQLCall =>
  isObject(p) &&
  typeof p.query === 'string' &&
  isObject(p.variables) &&
  typeof p.account === 'string' &&
  (p.id === undefined || typeof p.id === 'string')

const isAbortCall = (p: unknown): p is { id: string } => isObject(p) && typeof p.id === 'string'

const isRestOptions = (options: unknown): options is RestOptions =>
  isObject(options) &&
  (options.media === undefined || options.media === 'json' || options.media === 'raw')

const isMethod = (method: unknown) =>
  typeof method === 'string' && Method.valueFor(method) !== undefined

const isRestCall = (p: unknown): p is RestCall =>
  isObject(p) &&
  isMethod(p.method) &&
  typeof p.path === 'string' &&
  p.path.startsWith('/') &&
  isRestOptions(p.options) &&
  typeof p.account === 'string'

export type Route = (
  channel: unknown,
  payload: unknown,
  sender: SenderFrame | null,
) => Promise<Reply | null>

const isAccountCall = (p: unknown): p is { account: string } =>
  isObject(p) && typeof p.account === 'string'

const isInterview = (p: unknown): p is Record<string, unknown> & { id: string } =>
  isObject(p) && typeof p.id === 'string'

/** A new interview: no field, or the ID of an interview with the same folder. Never a path. */
const isOpen = (p: unknown): p is { like?: string } =>
  isObject(p) && Object.keys(p).every(key => key === 'like' && typeof p.like === 'string')

/** A turn of an interview. The page sends the history as text, and never a command or a path. */
const isTurnStart = (p: unknown): p is { id: string; input: Parameters<ForemanPort['start']>[1] } =>
  isInterview(p) &&
  isObject(p.input) &&
  typeof p.input.turnId === 'string' &&
  Array.isArray(p.input.history)

const isApprovalAnswer = (p: unknown): p is { id: string; toolCall: string; approved: boolean } =>
  isInterview(p) && typeof p.toolCall === 'string' && typeof p.approved === 'boolean'

/** Why the router refuses a message before it reads the payload, or null. */
function refusalOf(channel: unknown, sender: SenderFrame | null): string | null {
  if (!CHANNELS.includes(channel as Channel)) return ''
  if (sender === null) return ' from no frame'
  if (sender.origin !== APP_ORIGIN) return ` from the frame ${sender.origin}`
  return sender.parent === null ? null : ' from a child frame'
}

export function createRouter({
  accounts,
  app,
  device,
  fetch,
  foreman,
  apiUrl,
  log,
}: RouterDeps): Route {
  /** The accounts of the last list. A GitHub call needs one of them. */
  let known: Promise<Account[]> | null = null
  /** The accounts of gh first. A login in gh and in the app is one account of gh. */
  const list = () =>
    (known = Promise.all([accounts.list(), app.list()]).then(([gh, signedIn]) => {
      const logins = new Set(gh.map(a => a.login))
      return [...gh, ...signedIn.filter(a => !logins.has(a.login))]
    }))

  const client = (token: () => Promise<string>) =>
    createGitHubClient({ fetch, token, ...(apiUrl === undefined ? {} : { apiUrl }) })

  /** The GraphQL calls that the page can stop, by their ID. */
  const running = new Map<string, AbortController>()

  /** Only an account that Kiln lists, so no other text reaches the arguments of gh. */
  async function checked(account: string): Promise<Account> {
    const found = (await (known ?? list())).find(a => a.login === account)
    if (found === undefined)
      throw new GitHubError(GitHubErrorKind.Auth, `Kiln has no account ${account}`)
    return found
  }

  const github = async (account: string) => {
    const { source } = await checked(account)
    return client(() => (source === 'gh' ? accounts.token(account) : app.token(account)))
  }

  /** The device flow that runs now, if any. One at a time: a new start cancels the old one. */
  let pending: { code: PendingCode; stop: AbortController } | null = null
  const flow = (clientId: string): DeviceFlowDeps => ({ ...device, clientId, fetch })
  const cancel = () => {
    pending?.stop.abort(new GitHubError(GitHubErrorKind.Auth, 'You cancelled the sign-in.'))
    pending = null
  }

  async function startDevice(): Promise<unknown> {
    if (device.clientId === null)
      throw new GitHubError(
        GitHubErrorKind.Auth,
        'This build of Kiln has no client ID of the Kiln GitHub App.',
      )
    cancel()
    const code = await requestDeviceCode(flow(device.clientId))
    pending = { code, stop: new AbortController() }
    return {
      userCode: code.userCode,
      verificationUri: code.verificationUri,
      expiresAt: code.expiresAt,
    }
  }

  async function waitDevice(): Promise<Account> {
    const current = pending
    if (current === null || device.clientId === null)
      throw new GitHubError(GitHubErrorKind.Auth, 'Start the sign-in first.')
    const token = await pollForToken(flow(device.clientId), current.code, current.stop.signal)
    // The login of the new token: GET /user (REST description of @octokit/openapi 24.0.0).
    const { data } = await client(async () => token.token).rest<{ login: string }>(
      Method.Get,
      '/user',
    )
    current.stop.signal.throwIfAborted()
    await app.add(data.login, token)
    if (pending === current) pending = null
    known = null
    return { login: data.login, source: 'app' }
  }

  async function signOut(account: string): Promise<null> {
    const { source } = await checked(account)
    if (source === 'gh')
      throw new GitHubError(
        GitHubErrorKind.Auth,
        'Kiln does not sign out of gh. Run gh auth logout.',
      )
    await app.remove(account)
    known = null
    return null
  }

  const handlers: Record<Channel, (payload: unknown) => Promise<unknown> | null> = {
    'accounts:list': () => list(),
    'github:graphql': payload => {
      if (!isGraphQLCall(payload)) return null
      const { query, variables, account, id } = payload
      if (id === undefined) return github(account).then(c => c.graphql(query, variables))
      const stop = new AbortController()
      running.set(id, stop)
      return github(account)
        .then(c => c.graphql(query, variables, { signal: stop.signal }))
        .finally(() => running.delete(id))
    },
    // A call that ended has no controller: the stop does nothing.
    'github:abort': payload => {
      if (!isAbortCall(payload)) return null
      running.get(payload.id)?.abort(new DOMException('The page stopped the call.', 'AbortError'))
      return Promise.resolve(null)
    },
    'github:rest': payload => {
      if (!isRestCall(payload)) return null
      const { method, path, options, account } = payload
      return github(account).then(c => c.rest(Method.valueFor(method)!, path, options))
    },
    'auth:device-start': payload => (isObject(payload) ? startDevice() : null),
    'auth:device-wait': payload => (isObject(payload) ? waitDevice() : null),
    'auth:device-cancel': payload =>
      isObject(payload) ? Promise.resolve(cancel()).then(() => null) : null,
    'auth:sign-out': payload => (isAccountCall(payload) ? signOut(payload.account) : null),
    'foreman:open': payload => (isOpen(payload) ? foreman.open(payload.like) : null),
    'foreman:start': payload =>
      isTurnStart(payload) ? foreman.start(payload.id, payload.input) : null,
    'foreman:next': payload => (isInterview(payload) ? foreman.next(payload.id) : null),
    'foreman:answer': payload =>
      isApprovalAnswer(payload)
        ? foreman.answer(payload.id, payload.toolCall, payload.approved)
        : null,
    'foreman:stop': payload => (isInterview(payload) ? foreman.stop(payload.id) : null),
  }

  return async (channel, payload, sender) => {
    const name = String(channel)
    const refusal = refusalOf(channel, sender)
    if (refusal !== null) {
      log(`Kiln refused the IPC channel ${name}${refusal}`)
      return null
    }
    const call = handlers[channel as Channel](payload)
    if (call === null) {
      log(`Kiln refused a payload on the IPC channel ${name}`)
      return null
    }
    try {
      return { ok: true, value: await call }
    } catch (error) {
      return { ok: false, error: errorData(error) }
    }
  }
}
