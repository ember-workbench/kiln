import { describe, expect, it } from 'vitest'
import { GitHubError, GitHubErrorKind, Method } from '@kiln/github'
import {
  DesktopHost,
  FakeHost,
  FOUR_G,
  Unsupported,
  PWA,
  fakeMainProcess,
  transferMs,
} from '@kiln/host'

const LIST = 'query KilnList($search: String!) { viewer { login } }'
const RATE = { cost: 1, remaining: 4999, resetAt: '2026-12-04T23:00:00Z' }

describe('FakeHost', () => {
  it('answers a GraphQL call with the recorded answer of its operation name', async () => {
    const host = new FakeHost({ accounts: [{ login: 'joegaudet', source: 'gh' }] })
    host.respond('KilnList', { data: { viewer: { login: 'joegaudet' } }, rateLimit: RATE })
    const answer = await host.github.graphql(LIST, { search: 'is:pr' }, 'joegaudet')
    expect(answer).toEqual({ data: { viewer: { login: 'joegaudet' } }, rateLimit: RATE })
    expect(host.calls).toEqual([
      {
        kind: 'graphql',
        operation: 'KilnList',
        variables: { search: 'is:pr' },
        account: 'joegaudet',
      },
    ])
  })

  // The demo of the site: each GraphQL call spends a point, as GitHub counts them (NFR-6).
  it('counts the points down from a start, one for each GraphQL call', async () => {
    const host = new FakeHost({ accounts: [{ login: 'joegaudet', source: 'gh' }] })
      .respond('KilnList', { data: {}, rateLimit: RATE })
      .countPoints(4990)
    const remaining = async () =>
      (await host.github.graphql(LIST, {}, 'joegaudet')).rateLimit?.remaining

    expect(await remaining()).toBe(4989)
    expect(await remaining()).toBe(4988)
  })

  it('answers by account, so a test can switch accounts (FR-2)', async () => {
    const host = new FakeHost({
      accounts: [
        { login: 'joegaudet', source: 'gh' },
        { login: 'jg-review', source: 'gh' },
      ],
    })
    host.respond('KilnList', { data: { n: 1 }, rateLimit: null }, 'joegaudet')
    host.respond('KilnList', { data: { n: 2 }, rateLimit: null }, 'jg-review')
    expect((await host.github.graphql(LIST, {}, 'jg-review')).data).toEqual({ n: 2 })
    expect((await host.github.graphql(LIST, {}, 'joegaudet')).data).toEqual({ n: 1 })
  })

  it('can answer from the variables', async () => {
    const host = new FakeHost()
    host.respond('KilnList', variables => ({
      data: { echo: variables['search'] },
      rateLimit: null,
    }))
    expect((await host.github.graphql(LIST, { search: 'x' }, 'a')).data).toEqual({ echo: 'x' })
  })

  it('throws a recorded error', async () => {
    const host = new FakeHost()
    host.respond('KilnList', new Error('Bad credentials'))
    await expect(host.github.graphql(LIST, {}, 'a')).rejects.toThrow('Bad credentials')
  })

  it('refuses a call with no recorded answer, so a test never reaches the network', async () => {
    const host = new FakeHost()
    await expect(host.github.graphql(LIST, {}, 'a')).rejects.toThrow(
      'FakeHost: no answer for KilnList (account a)',
    )
  })

  it('lists its accounts and has the capabilities that the test gives', async () => {
    const host = new FakeHost({ capabilities: PWA, accounts: [{ login: 'a', source: 'app' }] })
    expect(host.capabilities()).toBe(PWA)
    expect(await host.accounts.list()).toEqual([{ login: 'a', source: 'app' }])
  })

  it('throws Unsupported for a restack on a host with no restack capability', async () => {
    const host = new FakeHost({ capabilities: PWA })
    await expect(host.operations.restack('joegaudet/ember-lattice', 12)).rejects.toBeInstanceOf(
      Unsupported,
    )
  })
})

describe('FakeHost: the network of the phone runs of NFR-5', () => {
  it('gives the time of an answer on 4G: one round trip, then the bytes at 9 Mbit/s', () => {
    expect(FOUR_G).toEqual({ mbps: 9, rttMs: 170 })
    expect(transferMs(0, FOUR_G)).toBe(170)
    // 112,500 bytes are 900,000 bits: 100 ms at 9 Mbit/s.
    expect(transferMs(112_500, FOUR_G)).toBe(270)
  })

  it('waits that time before each answer, with the network of the host', async () => {
    const waits: number[] = []
    const host = new FakeHost({
      network: { profile: FOUR_G, wait: async ms => void waits.push(ms) },
    })
    const answer = { data: { viewer: { login: 'joegaudet' } }, rateLimit: RATE }
    host.respond('KilnList', answer).respond('GET /x', { data: [1, 2] })

    await host.github.graphql(LIST, {}, 'joegaudet')
    await host.github.rest(Method.Get, '/x', {}, 'joegaudet')

    expect(waits).toEqual([
      transferMs(JSON.stringify(answer).length, FOUR_G),
      transferMs(JSON.stringify([1, 2]).length, FOUR_G),
    ])
  })
})

describe('FakeHost: a call that stops (rebuild FR-9)', () => {
  it('stops a GraphQL call when its signal aborts, also during the wait of the network', async () => {
    const host = new FakeHost({ network: { profile: FOUR_G, wait: () => new Promise(() => {}) } })
    host.respond('KilnList', { data: {}, rateLimit: null })
    const stop = new AbortController()

    const call = host.github
      .graphql(LIST, {}, 'joegaudet', { signal: stop.signal })
      .catch((e: unknown) => e)
    stop.abort(new DOMException('Stopped', 'AbortError'))

    expect(await call).toMatchObject({ name: 'AbortError', message: 'Stopped' })
    expect(host.stopped).toEqual(['KilnList'])
  })

  it('refuses a call whose signal aborted before it', async () => {
    const host = new FakeHost().respond('KilnList', { data: {}, rateLimit: null })

    const call = host.github.graphql(LIST, {}, 'joegaudet', { signal: AbortSignal.abort() })

    await expect(call).rejects.toMatchObject({ name: 'AbortError' })
    expect(host.stopped).toEqual(['KilnList'])
  })

  it('holds a call that matches until the test releases it', async () => {
    const host = new FakeHost().respond('KilnList', vars => ({
      data: { search: vars['search'] },
      rateLimit: null,
    }))
    const release = host.hold('KilnList', vars => vars['search'] === 'held')
    let answered = false

    const held = host.github.graphql(LIST, { search: 'held' }, 'joegaudet').then(answer => {
      answered = true
      return answer
    })
    const free = await host.github.graphql(LIST, { search: 'free' }, 'joegaudet')
    await new Promise(done => setTimeout(done, 0))

    expect(free.data).toEqual({ search: 'free' })
    expect(answered).toBe(false)
    release()
    expect((await held).data).toEqual({ search: 'held' })
  })

  it('stops a held call when its signal aborts', async () => {
    const host = new FakeHost().respond('KilnList', { data: {}, rateLimit: null })
    host.hold('KilnList')
    const stop = new AbortController()

    const call = host.github.graphql(LIST, {}, 'joegaudet', { signal: stop.signal })
    stop.abort(new DOMException('Stopped', 'AbortError'))

    await expect(call).rejects.toMatchObject({ name: 'AbortError' })
    expect(host.stopped).toEqual(['KilnList'])
  })
})

describe('FakeHost: a sign-in during the test', () => {
  it('lists an account that the test adds, as gh auth login does', async () => {
    const host = new FakeHost()
    expect(await host.accounts.list()).toEqual([])

    host.addAccount({ login: 'joegaudet', source: 'gh' })

    expect(await host.accounts.list()).toEqual([{ login: 'joegaudet', source: 'gh' }])
  })
})

describe('fakeMainProcess: the main process of the desktop, on a FakeHost', () => {
  it('answers each channel with a Reply, as the router of the main process does', async () => {
    const host = new FakeHost({ accounts: [{ login: 'joegaudet', source: 'gh' }] }).respond(
      'KilnList',
      { data: { viewer: { login: 'joegaudet' } }, rateLimit: null },
    )
    const main = fakeMainProcess(host)
    const desktop = new DesktopHost(main.invoke)

    expect(await desktop.accounts.list()).toEqual([{ login: 'joegaudet', source: 'gh' }])
    expect(await desktop.github.graphql('query KilnList { a }', {}, 'joegaudet')).toEqual({
      data: { viewer: { login: 'joegaudet' } },
      rateLimit: null,
    })
    expect(main.channels).toEqual(['accounts:list', 'github:graphql'])
  })

  it('gives a GitHubError back as an error reply', async () => {
    const host = new FakeHost().respond(
      'KilnList',
      new GitHubError(GitHubErrorKind.Auth, 'Bad credentials'),
    )
    const desktop = new DesktopHost(fakeMainProcess(host).invoke)

    await expect(desktop.github.graphql('query KilnList { a }', {}, 'x')).rejects.toMatchObject({
      kind: GitHubErrorKind.Auth,
      message: 'Bad credentials',
    })
  })

  describe('the device flow of the desktop (FR-2, DEC-25)', () => {
    it('gives the code, then the account that the test approves', async () => {
      const host = new FakeHost()

      const code = await host.deviceSignIn!.start()
      const wait = host.deviceSignIn!.wait()
      host.approveDevice('octo-app')

      expect(code.userCode).toBe('WDJB-MJHT')
      expect(await wait).toEqual({ login: 'octo-app', source: 'app' })
      expect(await host.accounts.list()).toEqual([{ login: 'octo-app', source: 'app' }])
      expect(host.deviceCalls).toEqual(['start', 'wait'])
    })

    it('fails the wait when the test denies the app, or the user cancels', async () => {
      const host = new FakeHost()
      await host.deviceSignIn!.start()
      const denied = host.deviceSignIn!.wait()
      host.failDevice(new Error('You did not approve Kiln on GitHub.'))
      await expect(denied).rejects.toThrow('You did not approve Kiln on GitHub.')

      const cancelled = host.deviceSignIn!.wait()
      await host.deviceSignIn!.cancel()
      await expect(cancelled).rejects.toThrow('You cancelled the sign-in.')
    })

    it('signs out of an account of the app', async () => {
      const host = new FakeHost({ accounts: [{ login: 'octo-app', source: 'app' }] })

      await host.deviceSignIn!.signOut('octo-app')

      expect(await host.accounts.list()).toEqual([])
      expect(host.deviceCalls).toEqual(['sign-out octo-app'])
    })

    it('is not on a host of the PWA', () => {
      expect(new FakeHost({ capabilities: PWA }).deviceSignIn).toBeUndefined()
    })

    it('answers on the channels of the main process', async () => {
      const host = new FakeHost()
      const { invoke, channels } = fakeMainProcess(host)

      expect(await invoke('auth:device-start', {})).toMatchObject({ ok: true })
      expect(channels).toEqual(['auth:device-start'])
    })
  })
})

describe('FakeHost: the Kiln server of the tracker', () => {
  it('has no Kiln server until a test serves an answer', () => {
    expect(new FakeHost().kilnServer).toBeUndefined()
  })

  it('answers a request with the recorded answer of its method and path, and lists the calls', async () => {
    const host = new FakeHost().serve('GET', '/flags', 200, { flags: {} })
    host.serve('POST', '/operate/flags/a/halt', 409, { error: 'no' })
    expect(await host.kilnServer!.request('GET', '/flags')).toEqual({
      status: 200,
      body: { flags: {} },
    })
    expect((await host.kilnServer!.request('POST', '/operate/flags/a/halt')).status).toBe(409)
    expect(host.serverCalls).toEqual(['GET /flags', 'POST /operate/flags/a/halt'])
  })

  it('answers from a function of the body, so a demo store can keep a write (TP-9)', async () => {
    let saved: unknown = null
    const host = new FakeHost()
      .serve('PUT', '/team/livery', body => {
        saved = body
        return { status: 200, body }
      })
      .serve('GET', '/team/livery', () =>
        saved === null ? { status: 404, body: {} } : { status: 200, body: saved },
      )
    expect((await host.kilnServer!.request('GET', '/team/livery')).status).toBe(404)
    await host.kilnServer!.request('PUT', '/team/livery', { name: 'Acme' })
    expect(await host.kilnServer!.request('GET', '/team/livery')).toEqual({
      status: 200,
      body: { name: 'Acme' },
    })
  })

  it('fails a request with no recorded answer, so a test never reaches a server', async () => {
    const host = new FakeHost().serve('GET', '/flags', 200, {})
    await expect(host.kilnServer!.request('GET', '/operate')).rejects.toThrow(
      'FakeHost has no answer for GET /operate',
    )
  })

  // The loading state (board Loading A): a test holds the Kiln server and the team room too, so
  // it sees the page while they load.
  it('holds a request to the Kiln server until the test releases it', async () => {
    const host = new FakeHost().serve('GET', '/operate', 200, { flags: [] })
    const release = host.hold('GET /operate')
    let answered = false
    const request = host.kilnServer!.request('GET', '/operate').then(answer => {
      answered = true
      return answer
    })
    await new Promise(resolve => setTimeout(resolve, 5))
    expect(answered).toBe(false)
    release()
    await expect(request).resolves.toEqual({ status: 200, body: { flags: [] } })
  })

  it('holds the open of the team room until the test releases it', async () => {
    const host = new FakeHost().withTeam(null)
    const release = host.hold('openTeam')
    let opened = false
    const open = host.tracker!.openTeam().then(team => {
      opened = true
      return team
    })
    await new Promise(resolve => setTimeout(resolve, 5))
    expect(opened).toBe(false)
    release()
    await expect(open).resolves.toBe(null)
  })
})
