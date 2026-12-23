// The Kiln server of the tracker in the PWA (Kiln Tracker FR-1, WI-6): WebHost gets a session
// with the GitHub token of the sign-in, then calls the server with the session. The GitHub token
// goes only to POST /session.
import { describe, expect, it } from 'vitest'
import { WebHost } from '@kiln/web'

const SERVER = 'https://kiln-server.example.com'
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function setup(answers: Response[]) {
  const sent: { method: string; url: string; authorization: string | null; body: unknown }[] = []
  const fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    sent.push({
      method: init.method ?? 'GET',
      url: String(input),
      authorization: new Headers(init.headers).get('authorization'),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
    })
    const answer = answers.shift()
    if (!answer) throw new Error('no answer left')
    return answer
  }
  const host = new WebHost(
    { token: 'ghu_1', login: 'joegaudet' },
    fetch as typeof globalThis.fetch,
    {
      trackerServer: SERVER,
    },
  )
  return { host, sent }
}

describe('WebHost: the Kiln server of the tracker', () => {
  it('has no port when the build has no Kiln server', () => {
    const host = new WebHost({ token: 'ghu_1', login: 'joegaudet' }, globalThis.fetch)
    expect(host.kilnServer).toBeUndefined()
  })

  it('gets a session once, then calls the server with it', async () => {
    const { host, sent } = setup([
      json({ session: 's_1', login: 'joegaudet', expires: 86400 }),
      json({ flags: {} }),
      json({ environment: 'production' }),
    ])
    expect(await host.kilnServer!.request('GET', '/flags')).toEqual({
      status: 200,
      body: { flags: {} },
    })
    await host.kilnServer!.request('POST', '/operate/flags/a/step')
    expect(sent).toEqual([
      { method: 'POST', url: `${SERVER}/session`, authorization: null, body: { token: 'ghu_1' } },
      { method: 'GET', url: `${SERVER}/flags`, authorization: 'Bearer s_1', body: null },
      {
        method: 'POST',
        url: `${SERVER}/operate/flags/a/step`,
        authorization: 'Bearer s_1',
        body: null,
      },
    ])
  })

  it('sends a JSON body with a POST, such as the samples of POST /metrics', async () => {
    const { host, sent } = setup([
      json({ session: 's_1', login: 'joegaudet', expires: 86400 }),
      new Response(null, { status: 204 }),
    ])
    const samples = [{ flag: 'a', variation: 'on', metric: 'm', count: 1, sum: 0 }]
    expect((await host.kilnServer!.request('POST', '/metrics', { samples })).status).toBe(204)
    expect(sent[1]).toEqual({
      method: 'POST',
      url: `${SERVER}/metrics`,
      authorization: 'Bearer s_1',
      body: { samples },
    })
  })

  it('gets a new session once when the server answers 401', async () => {
    const { host, sent } = setup([
      json({ session: 's_1', login: 'joegaudet', expires: 86400 }),
      json({ error: 'Sign in first' }, 401),
      json({ session: 's_2', login: 'joegaudet', expires: 86400 }),
      json({ flags: {} }),
    ])
    expect((await host.kilnServer!.request('GET', '/flags')).status).toBe(200)
    expect(sent.map(call => call.authorization)).toEqual([null, 'Bearer s_1', null, 'Bearer s_2'])
  })

  it('gives the status of the server when it refuses the session', async () => {
    const { host } = setup([json({ error: 'Bad credentials' }, 401)])
    expect(await host.kilnServer!.request('GET', '/operate')).toEqual({
      status: 401,
      body: { error: 'Bad credentials' },
    })
  })

  it('tries POST /session again after a network error, and does not keep the error', async () => {
    // The fake fetch throws when it has no answer left, as a fetch with no network does.
    const { host, sent } = setup([])
    await expect(host.kilnServer!.request('GET', '/flags')).rejects.toThrow()
    await expect(host.kilnServer!.request('GET', '/flags')).rejects.toThrow()
    expect(sent.map(call => call.url)).toEqual([`${SERVER}/session`, `${SERVER}/session`])
  })

  it('reads the answer of POST /session as a Millwork value, and refuses a bad one', async () => {
    const { host, sent } = setup([json({ session: 7, login: 'joegaudet', expires: 86400 })])
    expect(await host.kilnServer!.request('GET', '/flags')).toEqual({
      status: 502,
      body: { error: 'Kiln cannot read the session of the Kiln server' },
    })
    expect(sent).toHaveLength(1)
  })
})

describe('WebHost: the writes of the Connections settings', () => {
  it('has no port when the build has no Kiln server', () => {
    const host = new WebHost({ token: 'ghu_1', login: 'joegaudet' }, globalThis.fetch)
    expect(host.connections).toBeUndefined()
  })

  it('sends the GitHub token of the sign-in with a remove and a disconnect, with the session', async () => {
    const { host, sent } = setup([
      json({ session: 's_1', login: 'joegaudet', expires: 86400 }),
      json({ removed: 61002 }),
      json({ disconnected: true }),
    ])
    expect(await host.connections!.remove(61002)).toEqual({
      status: 200,
      body: { removed: 61002 },
    })
    await host.connections!.disconnect()
    expect(sent.slice(1)).toEqual([
      {
        method: 'POST',
        url: `${SERVER}/github/installations/61002/remove`,
        authorization: 'Bearer s_1',
        body: { token: 'ghu_1' },
      },
      {
        method: 'POST',
        url: `${SERVER}/github/disconnect`,
        authorization: 'Bearer s_1',
        body: { token: 'ghu_1' },
      },
    ])
  })
})
