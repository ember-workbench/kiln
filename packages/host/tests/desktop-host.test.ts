import { describe, expect, it } from 'vitest'
import { GitHubError, GitHubErrorKind, Method, StatusState } from '@kiln/github'
import {
  DESKTOP,
  DesktopHost,
  FakeHost,
  FOUR_G,
  Unsupported,
  errorData,
  fakeMainProcess,
  type Invoke,
} from '@kiln/host'

/** The kiln.invoke of the preload script, with recorded replies of the main process. */
function bridge(replies: Record<string, unknown>) {
  const calls: Array<[string, unknown]> = []
  const invoke: Invoke = async (channel, payload) => {
    calls.push([channel, payload])
    return replies[channel]
  }
  return { calls, host: new DesktopHost(invoke) }
}

describe('DesktopHost: a GraphQL call that stops (rebuild FR-9)', () => {
  const LIST = 'query KilnList { viewer { login } }'

  it('gives a call with a signal an ID, and on abort sends github:abort with that ID', async () => {
    const calls: Array<[string, unknown]> = []
    const host = new DesktopHost(async (channel, payload) => {
      calls.push([channel, payload])
      return channel === 'github:abort' ? { ok: true, value: null } : new Promise(() => {})
    })
    const stop = new AbortController()

    const call = host.github
      .graphql(LIST, {}, 'joegaudet', { signal: stop.signal })
      .catch((e: unknown) => e)
    stop.abort(new DOMException('Stopped', 'AbortError'))

    expect(await call).toMatchObject({ name: 'AbortError' })
    const id = (calls[0]![1] as { id: string }).id
    expect(typeof id).toBe('string')
    expect(calls).toEqual([
      ['github:graphql', { query: LIST, variables: {}, account: 'joegaudet', id }],
      ['github:abort', { id }],
    ])
  })

  it('gives each call its own ID', async () => {
    const ids: string[] = []
    const host = new DesktopHost(async (_channel, payload) => {
      ids.push((payload as { id: string }).id)
      return { ok: true, value: { data: {}, rateLimit: null } }
    })
    const { signal } = new AbortController()

    await host.github.graphql(LIST, {}, 'joegaudet', { signal })
    await host.github.graphql(LIST, {}, 'joegaudet', { signal })

    expect(new Set(ids).size).toBe(2)
  })

  it('stops the call in the main process, on a FakeHost', async () => {
    const fake = new FakeHost({ network: { profile: FOUR_G, wait: () => new Promise(() => {}) } })
    fake.respond('KilnList', { data: {}, rateLimit: null })
    const main = fakeMainProcess(fake)
    const host = new DesktopHost(main.invoke)
    const stop = new AbortController()

    const call = host.github
      .graphql(LIST, {}, 'joegaudet', { signal: stop.signal })
      .catch((e: unknown) => e)
    await Promise.resolve()
    stop.abort(new DOMException('Stopped', 'AbortError'))
    await call

    expect(main.channels).toEqual(['github:graphql', 'github:abort'])
    expect(fake.stopped).toEqual(['KilnList'])
  })
})

describe('DesktopHost: the host of the desktop build (DEC-13, NFR-1)', () => {
  it('has each capability of the desktop', () => {
    expect(bridge({}).host.capabilities()).toBe(DESKTOP)
  })

  it('lists the gh accounts of the main process', async () => {
    const accounts = [
      { login: 'joegaudet', source: 'gh' },
      { login: 'jg-review', source: 'gh' },
    ]
    const { host, calls } = bridge({ 'accounts:list': { ok: true, value: accounts } })

    expect(await host.accounts.list()).toEqual(accounts)
    expect(calls).toEqual([['accounts:list', {}]])
  })

  it('sends a GraphQL call with its account, and never a token', async () => {
    const answer = { data: { viewer: { login: 'jg-review' } }, rateLimit: null }
    const { host, calls } = bridge({ 'github:graphql': { ok: true, value: answer } })

    const result = await host.github.graphql('query KilnList { viewer { login } }', {}, 'jg-review')

    expect(result).toEqual(answer)
    expect(calls).toEqual([
      [
        'github:graphql',
        { query: 'query KilnList { viewer { login } }', variables: {}, account: 'jg-review' },
      ],
    ])
  })

  it('sends a REST call with its method, path and options', async () => {
    const { host, calls } = bridge({
      'github:rest': { ok: true, value: { status: 200, data: [] } },
    })

    await host.github.rest(Method.Get, '/user/installations', {}, 'joegaudet')

    expect(calls).toEqual([
      [
        'github:rest',
        { method: 'GET', path: '/user/installations', options: {}, account: 'joegaudet' },
      ],
    ])
  })

  // An enum is a String object with a class. IPC keeps neither, so the page sends the value
  // (rebuild FR-7), and the router of the main process checks a string.
  it('sends the value of each enum in a call, as a string', async () => {
    const { host, calls } = bridge({
      'github:rest': { ok: true, value: { status: 201, data: null } },
    })

    await host.github.rest(
      Method.Post,
      '/repos/o/r/statuses/abc',
      { body: { state: StatusState.Success, contexts: [StatusState.Pending] } },
      'joegaudet',
    )

    const payload = calls[0]![1] as { method: unknown; options: { body: unknown } }
    expect(typeof payload.method).toBe('string')
    expect(payload).toStrictEqual({
      method: 'POST',
      path: '/repos/o/r/statuses/abc',
      options: { body: { state: 'SUCCESS', contexts: ['PENDING'] } },
      account: 'joegaudet',
    })
    expect(structuredClone(payload)).toStrictEqual(payload)
  })

  it('gives an error of the main process back as the same GitHubError', async () => {
    const error = { kind: 'rate-limit', message: 'No points left', status: 403, resetAt: 'T' }
    const { host } = bridge({ 'github:graphql': { ok: false, error } })

    const failure = await host.github.graphql('query KilnList { a }', {}, 'joegaudet').catch(e => e)

    expect(failure).toBeInstanceOf(GitHubError)
    expect(failure).toMatchObject({ message: 'No points left', status: 403 })
    expect(failure.kind).toBe(GitHubErrorKind.RateLimit)
    expect(failure.resetAt).toBe('T')
  })

  it('a call that the main process refuses fails, and says so', async () => {
    const { host } = bridge({ 'github:graphql': null })

    await expect(host.github.graphql('query KilnList { a }', {}, 'joegaudet')).rejects.toThrow(
      'The desktop app refused the call github:graphql',
    )
  })

  it('has no restack until the writes of WI-6', async () => {
    await expect(
      bridge({}).host.operations.restack('ember-workbench/kiln', 12),
    ).rejects.toBeInstanceOf(Unsupported)
  })

  it('signs in with the Kiln GitHub App through the main process (FR-2, DEC-25)', async () => {
    const code = {
      userCode: 'WDJB-MJHT',
      verificationUri: 'https://github.com/login/device',
      expiresAt: '2026-12-05T10:15:00.000Z',
    }
    const { host, calls } = bridge({
      'auth:device-start': { ok: true, value: code },
      'auth:device-wait': { ok: true, value: { login: 'octo-app', source: 'app' } },
      'auth:device-cancel': { ok: true, value: null },
      'auth:sign-out': { ok: true, value: null },
    })

    expect(await host.deviceSignIn.start()).toEqual(code)
    expect(await host.deviceSignIn.wait()).toEqual({ login: 'octo-app', source: 'app' })
    await host.deviceSignIn.cancel()
    await host.deviceSignIn.signOut('octo-app')

    expect(calls).toEqual([
      ['auth:device-start', {}],
      ['auth:device-wait', {}],
      ['auth:device-cancel', {}],
      ['auth:sign-out', { account: 'octo-app' }],
    ])
  })
})

describe('errorData: an error of the main process as data for IPC', () => {
  it('sends the kind as its value', () => {
    const data = errorData(new GitHubError(GitHubErrorKind.Auth, 'Sign in again', { status: 401 }))

    expect(data).toStrictEqual({ kind: 'auth', message: 'Sign in again', status: 401 })
    expect(typeof data.kind).toBe('string')
  })

  it('sends another error as an http error', () => {
    expect(errorData(new Error('The disk is full'))).toStrictEqual({
      kind: 'http',
      message: 'The disk is full',
    })
  })
})
