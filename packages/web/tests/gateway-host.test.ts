// GatewayHost: Kiln in a host app. The host app signs the person in, and its server sends each
// call to the Kiln server and to GitHub. So the page has no token, and Kiln has no sign-in.
import { describe, expect, it } from 'vitest'
import { GitHubErrorKind, Method, REST } from '@kiln/github'
import type { KilnHost, TeamSource } from '@kiln/host'
import { GatewayHost, type TeamRoomOptions } from '@kiln/web'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function setup(answers: Response[], app: Partial<KilnHost> = {}) {
  const calls: { url: string; init: RequestInit }[] = []
  const opened: TeamRoomOptions[] = []
  const source = { login: 'ana' } as TeamSource
  const host = new GatewayHost(
    {
      login: 'ana',
      api: '/api/kiln',
      github: '/api/github',
      fetch: async (url, init = {}) => {
        calls.push({ url, init })
        const answer = answers.shift()
        if (!answer) throw new Error('no answer left')
        return answer
      },
      ...app,
    },
    {
      origin: 'https://host.example',
      openRoom: async options => {
        opened.push(options)
        return source
      },
    },
  )
  return { host, calls, opened, source }
}
const headersOf = (init: RequestInit) => new Headers(init.headers)

describe('GatewayHost', () => {
  it('has the one account of the host app, and no sign-in of Kiln', async () => {
    const { host } = setup([])
    expect(await host.accounts.list()).toEqual([{ login: 'ana', source: 'host' }])
    expect(host).not.toHaveProperty('deviceSignIn')
    // The two writes send the GitHub token of the person, which the page does not have.
    expect(host).not.toHaveProperty('connections')
  })

  it('has the features of the browser build', () => {
    const capabilities = setup([]).host.capabilities()
    expect(capabilities).toMatchObject({ build: 'pwa', restack: false, jobLogs: false })
  })

  it('reads GitHub through the host app, with no token', async () => {
    const { host, calls } = setup([json({ data: { viewer: { login: 'ana' } } }), json([])])
    const answer = await host.github.graphql('query KilnPage { viewer { login } }', {}, 'ana')
    expect(answer.data).toEqual({ viewer: { login: 'ana' } })
    await host.github.rest(Method.Get, REST.pullFiles.path('o', 'r', 1, 1), {}, 'ana')
    expect(calls.map(c => c.url)).toEqual([
      '/api/github/graphql',
      '/api/github/repos/o/r/pulls/1/files?per_page=100&page=1',
    ])
    expect(calls.map(c => headersOf(c.init).has('authorization'))).toEqual([false, false])
    expect(calls.map(c => c.init.cache)).toEqual(['no-store', 'no-store'])
  })

  it('refuses a GitHub call for a different account', async () => {
    const { host, calls } = setup([])
    await expect(host.github.graphql('query A { a }', {}, 'bo')).rejects.toMatchObject({
      kind: GitHubErrorKind.Auth,
    })
    expect(calls).toEqual([])
  })

  it('calls the Kiln server through the host app, with no session of its own', async () => {
    const { host, calls } = setup([json({ flags: {} }), json({ error: 'no' }, 403)])
    expect(await host.kilnServer.request('GET', '/flags')).toEqual({
      status: 200,
      body: { flags: {} },
    })
    expect(await host.kilnServer.request('PUT', '/team/livery', { name: 'A' })).toEqual({
      status: 403,
      body: { error: 'no' },
    })
    expect(calls.map(c => [c.init.method, c.url, c.init.body])).toEqual([
      ['GET', '/api/kiln/flags', undefined],
      ['PUT', '/api/kiln/team/livery', '{"name":"A"}'],
    ])
    expect(headersOf(calls[1]!.init).get('content-type')).toBe('application/json')
    // No token in the request, so the cache of the browser cannot tell two persons apart.
    expect(calls.map(c => c.init.cache)).toEqual(['no-store', 'no-store'])
  })

  it('gives null for a body that is not JSON', async () => {
    const { host } = setup([new Response('down', { status: 502 })])
    expect(await host.kilnServer.request('GET', '/teams')).toEqual({ status: 502, body: null })
  })

  it('opens the team room with a new room token for each connection', async () => {
    const { host, calls, opened, source } = setup([
      json({ teams: ['HAR', 'OPS'] }),
      json({ token: 'r_1', login: 'ana', expires: 60 }),
      json({ token: 'r_2', login: 'ana', expires: 60 }),
      json({ error: 'down' }, 503),
    ])
    expect(await host.tracker.openTeam()).toBe(source)
    expect(await host.tracker.openTeam()).toBe(source)
    expect(opened.map(o => [o.url, o.team, o.login])).toEqual([
      ['wss://host.example/api/kiln/dovetail/ws', 'HAR', 'ana'],
    ])
    const { token } = opened[0]!
    expect([await token(), await token(), await token()]).toEqual(['r_1', 'r_2', null])
    expect(calls.slice(1).map(c => [c.init.method, c.url])).toEqual(
      Array.from({ length: 3 }, () => ['POST', '/api/kiln/rooms/token']),
    )
  })

  it('keeps no unsent change on the device: the next person would send it', async () => {
    const { host, opened } = setup([json({ teams: ['HAR'] })])
    await host.tracker.openTeam()
    expect(opened[0]!.keepUnsent).toBe(false)
  })

  it('refuses a room token of a different person: the session of the host app changed', async () => {
    const { host, opened } = setup([
      json({ teams: ['HAR'] }),
      json({ token: 'r_1', login: 'bo', expires: 60 }),
      json({ token: 'r_2', login: 'ANA', expires: 60 }),
    ])
    await host.tracker.openTeam()
    expect(await opened[0]!.token()).toBeNull()
    expect(await opened[0]!.token()).toBe('r_2')
  })

  it.each(['https://evil.example/k', '//evil.example/k', '@evil.example/k', 'api/kiln', ''])(
    'refuses the address %j, which is not a path of the host app',
    bad => {
      expect(() => setup([], { api: bad })).toThrow('path')
      expect(() => setup([], { github: bad })).toThrow('path')
    },
  )

  it('gives no room token when the network fails, so the connection tries again', async () => {
    const { host, opened } = setup([json({ teams: ['HAR'] })])
    await host.tracker.openTeam()
    expect(await opened[0]!.token()).toBeNull()
  })

  it('uses ws for a host app on this computer', async () => {
    const opened: string[] = []
    const host = new GatewayHost(
      { login: 'ana', api: '/k', github: '/g', fetch: async () => json({ teams: ['HAR'] }) },
      {
        origin: 'http://localhost:4200',
        openRoom: async options => {
          opened.push(options.url)
          return {} as TeamSource
        },
      },
    )
    await host.tracker.openTeam()
    expect(opened).toEqual(['ws://localhost:4200/k/dovetail/ws'])
  })

  it('links the install page that the host app gives, or none', async () => {
    const installUrl = 'https://github.com/apps/kiln'
    expect(await setup([], { installUrl }).host.installUrl()).toBe(installUrl)
    expect(await setup([]).host.installUrl()).toBeNull()
  })
})
