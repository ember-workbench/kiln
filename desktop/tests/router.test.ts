import { describe, expect, it } from 'vitest'
import { runAgentTurn } from '@foreman-ts/core'
import { foremanSessions, type Account } from '@kiln/host'
import { APP_ORIGIN } from '../src/app.ts'
import type { AppToken } from '../src/device-flow.ts'
import { createRouter, type SenderFrame } from '../src/router.ts'

const APP_FRAME: SenderFrame = { origin: APP_ORIGIN, parent: null }
const ACCOUNTS: Account[] = [
  { login: 'joegaudet', source: 'gh' },
  { login: 'jg-review', source: 'gh' },
]
const TOKENS: Record<string, string> = { joegaudet: 'gho_joe', 'jg-review': 'gho_review' }

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const CODE = {
  device_code: 'dc_123',
  user_code: 'WDJB-MJHT',
  verification_uri: 'https://github.com/login/device',
  expires_in: 900,
  interval: 5,
}

/** The accounts of the Kiln GitHub App, in memory. */
function memoryApp(initial: Record<string, string> = {}) {
  const tokens = new Map(Object.entries(initial))
  return {
    tokens,
    list: async (): Promise<Account[]> =>
      [...tokens.keys()].map(login => ({ login, source: 'app' })),
    add: async (login: string, token: AppToken) => void tokens.set(login, token.token),
    remove: async (login: string) => void tokens.delete(login),
    token: async (login: string) => tokens.get(login)!,
  }
}

/**
 * The main process with fake gh and a fake GitHub: no test calls the network. github.com answers
 * the device flow; each other call gets `answer`. With `hold`, the poll waits until a cancel.
 */
function setup(
  answer: () => Response = () => json({ data: { viewer: { login: 'jg-review' } } }),
  options: {
    app?: ReturnType<typeof memoryApp>
    clientId?: string | null
    hold?: boolean
    /** Each call to api.github.com waits until its signal aborts. */
    stall?: boolean
  } = {},
) {
  const log: string[] = []
  const tokens: string[] = []
  const requests: Array<{ url: string; authorization: string | null }> = []
  const methods: string[] = []
  const signals: (AbortSignal | null | undefined)[] = []
  const app = options.app ?? memoryApp()
  const route = createRouter({
    accounts: {
      list: async () => ACCOUNTS,
      token: async login => {
        tokens.push(login)
        return TOKENS[login]!
      },
    },
    app,
    device: {
      clientId: options.clientId === undefined ? 'Iv23liKiln' : options.clientId,
      now: () => Date.parse('2026-12-05T10:00:00Z'),
      sleep: (_ms, signal) =>
        signal.aborted
          ? Promise.reject(signal.reason)
          : options.hold
            ? new Promise((_resolve, reject) =>
                signal.addEventListener('abort', () => reject(signal.reason)),
              )
            : Promise.resolve(),
    },
    fetch: (async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = String(input)
      requests.push({ url, authorization: new Headers(init.headers).get('authorization') })
      methods.push(init.method ?? 'GET')
      if (url === 'https://github.com/login/device/code') return json(CODE)
      if (url === 'https://github.com/login/oauth/access_token')
        return json({ access_token: 'ghu_app', scope: '' })
      signals.push(init.signal)
      const signal = init.signal
      if (options.stall && signal)
        return new Promise<Response>((_resolve, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason)),
        )
      return answer()
    }) as typeof globalThis.fetch,
    foreman: foremanSessions({
      agentFor: () => ({
        name: 'claude',
        run: (input, options = {}) =>
          runAgentTurn(input, options, {}, async function* (turn) {
            yield* turn.text('What is the idea?')
          }),
      }),
      pickFolder: async () => '/repos/ember-lattice',
    }),
    log: line => void log.push(line),
  })
  return { route, log, tokens, requests, methods, app, signals }
}

const graphql = (account: string) => ({
  query: 'query KilnList { viewer { login } }',
  variables: {},
  account,
})

describe('the IPC router of the main process (NFR-1)', () => {
  it('lists the gh accounts for the app frame', async () => {
    const { route } = setup()

    expect(await route('accounts:list', {}, APP_FRAME)).toEqual({ ok: true, value: ACCOUNTS })
  })

  it('adds the token of the account to a GitHub call, and the reply has no token', async () => {
    const { route, requests } = setup()

    const reply = await route('github:graphql', graphql('jg-review'), APP_FRAME)

    expect(reply).toEqual({
      ok: true,
      value: { data: { viewer: { login: 'jg-review' } }, rateLimit: null },
    })
    expect(requests).toEqual([
      { url: 'https://api.github.com/graphql', authorization: 'Bearer gho_review' },
    ])
    expect(JSON.stringify(reply)).not.toContain('gho_')
  })

  it('stops the GraphQL call of an ID on github:abort (rebuild FR-9)', async () => {
    const { route, signals } = setup(undefined, { stall: true })

    const call = route('github:graphql', { ...graphql('jg-review'), id: 'call-1' }, APP_FRAME)
    await new Promise(done => setTimeout(done, 0))
    const abort = await route('github:abort', { id: 'call-1' }, APP_FRAME)

    expect(abort).toEqual({ ok: true, value: null })
    expect(signals.map(signal => signal?.aborted)).toEqual([true])
    expect(await call).toMatchObject({ ok: false })
  })

  it('answers github:abort for an ID that has no call, as a call that ended', async () => {
    const { route } = setup()

    expect(await route('github:abort', { id: 'no-call' }, APP_FRAME)).toEqual({
      ok: true,
      value: null,
    })
  })

  it('refuses github:abort with no ID', async () => {
    const { route } = setup()

    expect(await route('github:abort', {}, APP_FRAME)).toBeNull()
  })

  it('sends a REST call to api.github.com', async () => {
    const { route, requests } = setup(() => json([]))

    const reply = await route(
      'github:rest',
      { method: 'GET', path: '/user/installations', options: {}, account: 'joegaudet' },
      APP_FRAME,
    )

    expect(reply).toEqual({ ok: true, value: { status: 200, data: [] } })
    expect(requests.map(r => r.url)).toEqual(['https://api.github.com/user/installations'])
  })

  // The page sends the value of the Method enum (rebuild FR-7). The router reads it back as
  // the member, and the client sends its text.
  it('sends a REST call with the method that the page names', async () => {
    const { route, methods } = setup(() => json({ id: 1 }))

    const reply = await route(
      'github:rest',
      {
        method: 'POST',
        path: '/repos/o/r/issues/1/comments',
        options: { body: { body: 'Looks good' } },
        account: 'joegaudet',
      },
      APP_FRAME,
    )

    expect(reply).toEqual({ ok: true, value: { status: 200, data: { id: 1 } } })
    expect(methods).toEqual(['POST'])
  })

  it('takes only the media that the client knows, and a path of the API', async () => {
    const { route } = setup(() => json([]))
    const rest = (fields: object) =>
      route(
        'github:rest',
        { method: 'GET', path: '/user', options: {}, account: 'joegaudet', ...fields },
        APP_FRAME,
      )

    expect(await rest({ options: { media: 'json' } })).toMatchObject({ ok: true })
    expect(await rest({ options: { media: 'raw' } })).toMatchObject({ ok: true })
    expect(await rest({ options: { media: 'html' } })).toBeNull()
    expect(await rest({ options: [] })).toBeNull()
    expect(await rest({ path: 'user' })).toBeNull()
    expect(await rest({ path: 7 })).toBeNull()
    expect(await rest({ account: undefined })).toBeNull()
  })

  it('refuses each part of a GraphQL call that has another type', async () => {
    const { route, tokens } = setup()

    for (const fields of [{ query: 1 }, { variables: [] }, { account: 1 }, { id: 1 }])
      expect(
        await route('github:graphql', { ...graphql('joegaudet'), ...fields }, APP_FRAME),
      ).toBeNull()
    expect(await route('github:graphql', null, APP_FRAME)).toBeNull()
    expect(tokens).toEqual([])
  })

  it('refuses a sign-in call with no payload', async () => {
    const { route, requests } = setup()

    for (const channel of ['auth:device-start', 'auth:device-wait', 'auth:device-cancel'])
      expect(await route(channel, null, APP_FRAME)).toBeNull()
    expect(requests).toEqual([])
  })

  it('refuses a method that is not a string, as a String object from IPC', async () => {
    const { route, log } = setup()

    const payload = { method: Object('GET'), path: '/user', options: {}, account: 'joegaudet' }

    expect(await route('github:rest', payload, APP_FRAME)).toBeNull()
    expect(log).toEqual(['Kiln refused a payload on the IPC channel github:rest'])
  })

  it('ignores a channel that is not in the allowlist, and logs the channel', async () => {
    const { route, log } = setup()

    expect(await route('shell:open', { url: 'file:///etc/passwd' }, APP_FRAME)).toBeNull()
    expect(log).toEqual(['Kiln refused the IPC channel shell:open'])
  })

  it('ignores a message from a document frame or from no frame, and logs the channel', async () => {
    const { route, log, tokens } = setup()

    expect(
      await route('github:graphql', graphql('joegaudet'), { origin: 'null', parent: {} }),
    ).toBe(null)
    expect(await route('accounts:list', {}, { origin: APP_ORIGIN, parent: {} })).toBeNull()
    expect(await route('accounts:list', {}, null)).toBeNull()
    expect(log).toEqual([
      'Kiln refused the IPC channel github:graphql from the frame null',
      'Kiln refused the IPC channel accounts:list from a child frame',
      'Kiln refused the IPC channel accounts:list from no frame',
    ])
    expect(tokens).toEqual([])
  })

  it('ignores a payload with the wrong shape', async () => {
    const { route, log } = setup()

    expect(await route('github:graphql', { query: 1, account: 'joegaudet' }, APP_FRAME)).toBeNull()
    expect(
      await route(
        'github:rest',
        { method: 'TRACE', path: '/user', options: {}, account: 'joegaudet' },
        APP_FRAME,
      ),
    ).toBeNull()
    expect(log).toEqual([
      'Kiln refused a payload on the IPC channel github:graphql',
      'Kiln refused a payload on the IPC channel github:rest',
    ])
  })

  it('gets no token for an account that Kiln does not list', async () => {
    const { route, tokens } = setup()

    const reply = await route('github:graphql', graphql('--hostname=evil.example'), APP_FRAME)

    expect(reply).toEqual({
      ok: false,
      error: { kind: 'auth', message: 'Kiln has no account --hostname=evil.example' },
    })
    expect(tokens).toEqual([])
  })

  it('gives a GitHub error back as data, with its kind', async () => {
    const { route } = setup(() => json({ message: 'Bad credentials' }, 401))

    const reply = await route('github:graphql', graphql('joegaudet'), APP_FRAME)

    expect(reply).toMatchObject({ ok: false, error: { kind: 'auth', status: 401 } })
  })
})

describe('the sign-in with the Kiln GitHub App on the desktop (FR-2, DEC-25)', () => {
  it('lists the accounts of gh first, then the accounts of the app, each login once', async () => {
    const { route } = setup(undefined, {
      app: memoryApp({ 'octo-app': 'ghu_octo', 'jg-review': 'ghu_dup' }),
    })

    expect(await route('accounts:list', {}, APP_FRAME)).toEqual({
      ok: true,
      value: [...ACCOUNTS, { login: 'octo-app', source: 'app' }],
    })
  })

  it('adds the token of the app to a call of an account of the app', async () => {
    const { route, requests, tokens } = setup(undefined, {
      app: memoryApp({ 'octo-app': 'ghu_octo' }),
    })

    await route('github:graphql', graphql('octo-app'), APP_FRAME)

    expect(requests).toEqual([
      { url: 'https://api.github.com/graphql', authorization: 'Bearer ghu_octo' },
    ])
    expect(tokens).toEqual([])
  })

  it('gives the page the user code, and keeps the device code in the main process', async () => {
    const { route } = setup()

    const reply = await route('auth:device-start', {}, APP_FRAME)

    expect(reply).toEqual({
      ok: true,
      value: {
        userCode: 'WDJB-MJHT',
        verificationUri: 'https://github.com/login/device',
        expiresAt: '2026-12-05T10:15:00.000Z',
      },
    })
    expect(JSON.stringify(reply)).not.toContain('dc_123')
  })

  it('waits for the approval, reads the login, keeps the token and lists the account', async () => {
    const { route, requests, app } = setup(() => json({ login: 'octo-app', id: 1 }))
    await route('auth:device-start', {}, APP_FRAME)

    const reply = await route('auth:device-wait', {}, APP_FRAME)

    expect(reply).toEqual({ ok: true, value: { login: 'octo-app', source: 'app' } })
    expect(JSON.stringify(reply)).not.toContain('ghu_')
    expect(requests.at(-1)).toEqual({
      url: 'https://api.github.com/user',
      authorization: 'Bearer ghu_app',
    })
    expect(app.tokens.get('octo-app')).toBe('ghu_app')
    expect(await route('accounts:list', {}, APP_FRAME)).toEqual({
      ok: true,
      value: [...ACCOUNTS, { login: 'octo-app', source: 'app' }],
    })
  })

  it('keeps a new start when an old wait ends after it', async () => {
    const { route } = setup(() => json({ login: 'octo-app', id: 1 }))
    await route('auth:device-start', {}, APP_FRAME)
    const wait = route('auth:device-wait', {}, APP_FRAME)

    await route('auth:device-start', {}, APP_FRAME)

    expect(await wait).toMatchObject({ ok: false })
    expect(await route('auth:device-wait', {}, APP_FRAME)).toMatchObject({ ok: true })
  })

  it('stops the wait when the user cancels', async () => {
    const { route, app } = setup(undefined, { hold: true })
    await route('auth:device-start', {}, APP_FRAME)

    const wait = route('auth:device-wait', {}, APP_FRAME)
    expect(await route('auth:device-cancel', {}, APP_FRAME)).toEqual({ ok: true, value: null })

    expect(await wait).toEqual({
      ok: false,
      error: { kind: 'auth', message: 'You cancelled the sign-in.' },
    })
    expect(app.tokens.size).toBe(0)
  })

  it('keeps no account when the user cancels while Kiln reads the login', async () => {
    let cancel = () => {}
    const { route, app } = setup(() => {
      cancel()
      return json({ login: 'octo-app', id: 1 })
    })
    cancel = () => void route('auth:device-cancel', {}, APP_FRAME)
    await route('auth:device-start', {}, APP_FRAME)

    expect(await route('auth:device-wait', {}, APP_FRAME)).toEqual({
      ok: false,
      error: { kind: 'auth', message: 'You cancelled the sign-in.' },
    })
    expect(app.tokens.size).toBe(0)
  })

  it('has no wait before a start', async () => {
    const { route } = setup()

    expect(await route('auth:device-wait', {}, APP_FRAME)).toEqual({
      ok: false,
      error: { kind: 'auth', message: 'Start the sign-in first.' },
    })
  })

  it('says so when the build has no client ID of the app', async () => {
    const { route, requests } = setup(undefined, { clientId: null })

    expect(await route('auth:device-start', {}, APP_FRAME)).toEqual({
      ok: false,
      error: {
        kind: 'auth',
        message: 'This build of Kiln has no client ID of the Kiln GitHub App.',
      },
    })
    expect(requests).toEqual([])
  })

  it('signs out of an account of the app, and never out of gh', async () => {
    const { route, app } = setup(undefined, { app: memoryApp({ 'octo-app': 'ghu_octo' }) })

    expect(await route('auth:sign-out', { account: 'octo-app' }, APP_FRAME)).toEqual({
      ok: true,
      value: null,
    })
    expect(app.tokens.size).toBe(0)
    expect(await route('auth:sign-out', { account: 'joegaudet' }, APP_FRAME)).toEqual({
      ok: false,
      error: { kind: 'auth', message: 'Kiln does not sign out of gh. Run gh auth logout.' },
    })
    expect(await route('auth:sign-out', { account: 1 }, APP_FRAME)).toBeNull()
  })

  it('runs a turn of an interview with Foreman (K-4)', async () => {
    const { route } = setup()
    const input = { turnId: 't1', history: [] }

    const open = await route('foreman:open', {}, APP_FRAME)
    expect(open).toEqual({ ok: true, value: { id: 'interview-1', folder: '/repos/ember-lattice' } })
    await route('foreman:start', { id: 'interview-1', input }, APP_FRAME)
    const types: string[] = []
    for (let done = false; !done;) {
      const reply = await route('foreman:next', { id: 'interview-1' }, APP_FRAME)
      const value = (reply as { value: { events: { type: string }[]; done: boolean } }).value
      types.push(...value.events.map(event => event.type))
      done = value.done
    }

    expect(types).toContain('text-delta')
    expect(types.at(-1)).toBe('done')
    expect(await route('foreman:stop', { id: 'interview-1' }, APP_FRAME)).toMatchObject({
      ok: true,
    })
  })

  it('refuses a Foreman payload with the wrong shape, as a path or a command (K-4)', async () => {
    const { route, log } = setup()

    expect(await route('foreman:open', 'x', APP_FRAME)).toBeNull()
    expect(await route('foreman:open', { like: '/etc', folder: '/etc' }, APP_FRAME)).toBeNull()
    expect(await route('foreman:open', { like: 7 }, APP_FRAME)).toBeNull()
    expect(await route('foreman:start', { id: 'interview-1' }, APP_FRAME)).toBeNull()
    expect(
      await route(
        'foreman:start',
        { id: 'interview-1', input: { turnId: 1, history: [] } },
        APP_FRAME,
      ),
    ).toBeNull()
    expect(await route('foreman:next', {}, APP_FRAME)).toBeNull()
    expect(
      await route(
        'foreman:answer',
        { id: 'interview-1', toolCall: 'w1', approved: 'yes' },
        APP_FRAME,
      ),
    ).toBeNull()
    expect(await route('foreman:stop', { id: 7 }, APP_FRAME)).toBeNull()
    expect(log).toHaveLength(8)
  })

  it('sends the answer to a tool call to the interview (K-4)', async () => {
    const { route } = setup()

    expect(
      await route(
        'foreman:answer',
        { id: 'interview-9', toolCall: 'w1', approved: true },
        APP_FRAME,
      ),
    ).toMatchObject({ ok: false, error: { message: 'Kiln has no interview interview-9' } })
  })

  it('gives the error of an interview that Kiln did not open as data (K-4)', async () => {
    const { route } = setup()

    expect(await route('foreman:next', { id: 'interview-9' }, APP_FRAME)).toMatchObject({
      ok: false,
      error: { message: 'Kiln has no interview interview-9' },
    })
  })
})
