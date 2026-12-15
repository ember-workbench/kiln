import { describe, expect, it } from 'vitest'
import { checkServer, HOSTED_SERVER, signInServer } from '@kiln/web'

const health = { kiln: '1.0.0', app: { slug: 'kiln-review', clientId: 'Iv23liKiln' } }

function fetchAnswering(answer: Response | Error) {
  const urls: string[] = []
  const fetch = async (url: string | URL | Request) => {
    urls.push(String(url))
    if (answer instanceof Error) throw answer
    return answer
  }
  return { fetch: fetch as typeof globalThis.fetch, urls }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('checkServer (FR-3, FR-29)', () => {
  it('reads GET /health of the server, and gives the client ID of its GitHub App', async () => {
    const { fetch, urls } = fetchAnswering(json(health))

    await expect(checkServer(HOSTED_SERVER, fetch)).resolves.toEqual(health)
    expect(urls).toEqual(['https://kiln-auth.ember-workbench.dev/health'])
  })

  it('accepts a URL with a slash at the end', async () => {
    const { fetch, urls } = fetchAnswering(json(health))

    await checkServer('https://auth.acme.dev/', fetch)

    expect(urls).toEqual(['https://auth.acme.dev/health'])
  })

  it('refuses a URL that is not https', async () => {
    const { fetch } = fetchAnswering(json(health))

    await expect(checkServer('http://auth.acme.dev', fetch)).rejects.toThrow(
      'The server URL must start with https://',
    )
  })

  it('refuses a server of another major API version', async () => {
    const { fetch } = fetchAnswering(json({ ...health, kiln: '2.0.0' }))

    await expect(checkServer(HOSTED_SERVER, fetch)).rejects.toThrow(
      'The server has API version 2.0.0. Kiln needs version 1.',
    )
  })

  it('gives the error of the server', async () => {
    const { fetch } = fetchAnswering(
      json({ error: 'GitHub refused the key of the app (HTTP 401)' }, 502),
    )

    await expect(checkServer(HOSTED_SERVER, fetch)).rejects.toThrow(
      'The server answered HTTP 502: GitHub refused the key of the app (HTTP 401)',
    )
  })

  it('says when the server does not answer', async () => {
    const { fetch } = fetchAnswering(new TypeError('Failed to fetch'))

    await expect(checkServer(HOSTED_SERVER, fetch)).rejects.toThrow('The server did not answer')
  })
})

describe('signInServer', () => {
  it('is the hosted server when the build sets none', () => {
    expect(signInServer(null)).toBe(HOSTED_SERVER)
    expect(signInServer(undefined)).toBe(HOSTED_SERVER)
    expect(signInServer('')).toBe(HOSTED_SERVER)
  })

  it('is the server of the build (KILN_SERVER), with no slash at the end', () => {
    expect(signInServer('https://auth.acme.dev/')).toBe('https://auth.acme.dev')
    expect(signInServer('https://kiln-auth.test')).toBe('https://kiln-auth.test')
  })

  it('refuses a build server that is not https', () => {
    expect(() => signInServer('http://localhost:3101')).toThrow(
      'The server URL must start with https://',
    )
  })
})
