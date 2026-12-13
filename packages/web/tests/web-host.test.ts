import { Method } from '@kiln/github'
import { describe, expect, it } from 'vitest'
import { PWA, Unsupported } from '@kiln/host'
import { WebHost } from '@kiln/web'

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })

function setup() {
  const session = { token: null as string | null, login: null as string | null }
  const sent: { url: string; authorization: string | null }[] = []
  const fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    sent.push({ url: String(input), authorization: new Headers(init.headers).get('authorization') })
    return json({ data: { viewer: { login: 'joegaudet' } } })
  }
  const host = new WebHost(session, fetch as typeof globalThis.fetch)
  return { session, sent, host }
}

describe('WebHost: the host of the PWA (FR-1, FR-3)', () => {
  it('has the capabilities of the PWA', () => {
    expect(setup().host.capabilities()).toBe(PWA)
  })

  it('has no account before the sign-in, and one account of the app after it', async () => {
    const { session, host } = setup()
    await expect(host.accounts.list()).resolves.toEqual([])

    session.token = 'ghu_1'
    session.login = 'joegaudet'

    await expect(host.accounts.list()).resolves.toEqual([{ login: 'joegaudet', source: 'app' }])
  })

  it('calls GitHub with the user token of the sign-in at each call', async () => {
    const { session, sent, host } = setup()
    session.token = 'ghu_1'
    session.login = 'joegaudet'
    await host.github.graphql('query { viewer { login } }', {}, 'joegaudet')

    session.token = 'ghu_2'
    await host.github.graphql('query { viewer { login } }', {}, 'joegaudet')

    expect(sent).toEqual([
      { url: 'https://api.github.com/graphql', authorization: 'Bearer ghu_1' },
      { url: 'https://api.github.com/graphql', authorization: 'Bearer ghu_2' },
    ])
  })

  it('gives the signal of a GraphQL call to fetch, so the call can stop (rebuild FR-9)', async () => {
    const signals: (AbortSignal | null | undefined)[] = []
    const fetch = async (_input: string | URL | Request, init: RequestInit = {}) => {
      signals.push(init.signal)
      return json({ data: { viewer: { login: 'joegaudet' } } })
    }
    const host = new WebHost(
      { token: 'ghu_1', login: 'joegaudet' },
      fetch as typeof globalThis.fetch,
    )
    const stop = new AbortController()

    await host.github.graphql('query { viewer { login } }', {}, 'joegaudet', {
      signal: stop.signal,
    })

    expect(signals).toEqual([stop.signal])
  })

  it('refuses a call with no sign-in, and sends nothing', async () => {
    const { sent, host } = setup()

    await expect(host.github.rest(Method.Get, '/user', {}, 'joegaudet')).rejects.toThrow(
      'Kiln is not signed in',
    )
    expect(sent).toEqual([])
  })

  it('refuses a call for an account that is not the account of the sign-in', async () => {
    const { session, sent, host } = setup()
    session.token = 'ghu_1'
    session.login = 'joegaudet'

    await expect(host.github.graphql('query { viewer { login } }', {}, 'acme-joe')).rejects.toThrow(
      'The PWA has only the account joegaudet',
    )
    expect(sent).toEqual([])
  })

  it('has no restack: the desktop app does it', async () => {
    await expect(
      setup().host.operations.restack('ember-workbench/kiln', 12),
    ).rejects.toBeInstanceOf(Unsupported)
  })
})

describe('WebHost.installUrl (FR-9)', () => {
  it('gives the page of the app from the slug of GET /health, and reads it once', async () => {
    const urls: string[] = []
    const fetch = async (input: string | URL | Request) => {
      urls.push(String(input))
      return json({ kiln: '1.0.0', app: { slug: 'kiln', clientId: 'Iv1.abc' } })
    }
    const host = new WebHost(
      { token: 'ghu_1', login: 'joegaudet', server: 'https://kiln-auth.example' },
      fetch as typeof globalThis.fetch,
    )

    expect(await host.installUrl()).toBe('https://github.com/apps/kiln')
    expect(await host.installUrl()).toBe('https://github.com/apps/kiln')
    expect(urls).toEqual(['https://kiln-auth.example/health'])
  })

  it('gives null with no server, or when the server does not answer', async () => {
    const down = async () => {
      throw new TypeError('Failed to fetch')
    }
    expect(await setup().host.installUrl()).toBeNull()
    const host = new WebHost(
      { token: 'ghu_1', login: 'joegaudet', server: 'https://kiln-auth.example' },
      down as typeof globalThis.fetch,
    )
    expect(await host.installUrl()).toBeNull()
  })
})
