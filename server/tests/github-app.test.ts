// The installation token of the Kiln GitHub App on the org, for the GitHub calls of the roles
// (ADR 0014). The server signs a JWT with the private key of the app, finds the installation of
// the org, and asks for a token with the organization permission Members: read only.
// https://docs.github.com/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-json-web-token-jwt-for-a-github-app
import { createVerify, generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { installationTokens } from '../src/github-app.ts'
import { fakeGitHub, GITHUB_API, INSTALLATION_ID, INSTALLATION_TOKEN, ORG } from './github-org.ts'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const PEM = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString()
const T0 = Date.UTC(2016, 6, 11, 21, 0, 0)
/** The `expires_at` of the recorded answer: 2016-07-11T22:14:10Z. */
const EXPIRES = Date.UTC(2016, 6, 11, 22, 14, 10)

function tokensOf(options: { appId?: string; privateKey?: string } = {}) {
  const github = fakeGitHub()
  let now = T0
  const token = installationTokens({
    appId: 'appId' in options ? options.appId : '6090073',
    privateKey: 'privateKey' in options ? options.privateKey : PEM,
    org: ORG,
    apiUrl: GITHUB_API,
    fetch: github.fetch,
    now: () => now,
  })
  return { github, token, later: (ms: number) => void (now += ms) }
}

const claimsOf = (jwt: string) => {
  const [head, body, signature] = jwt.split('.')
  const verified = createVerify('RSA-SHA256')
    .update(`${head}.${body}`)
    .verify(publicKey, signature!, 'base64url')
  return {
    verified,
    head: JSON.parse(Buffer.from(head!, 'base64url').toString()) as unknown,
    body: JSON.parse(Buffer.from(body!, 'base64url').toString()) as unknown,
  }
}

describe('the installation token of the Kiln GitHub App', () => {
  it('finds the installation of the org with a JWT of the app, then asks for Members: read', async () => {
    const { github, token } = tokensOf()
    expect(await token()).toBe(INSTALLATION_TOKEN)
    expect(github.calls.map(call => [call.method, call.path])).toEqual([
      ['GET', `/orgs/${ORG}/installation`],
      ['POST', `/app/installations/${INSTALLATION_ID}/access_tokens`],
    ])
    expect(github.calls[1]!.body).toEqual({ permissions: { members: 'read' } })
    for (const call of github.calls) {
      const jwt = /^Bearer (.+)$/.exec(call.authorization ?? '')![1]!
      expect(claimsOf(jwt)).toEqual({
        verified: true,
        head: { alg: 'RS256', typ: 'JWT' },
        body: { iat: T0 / 1000 - 60, exp: T0 / 1000 + 540, iss: '6090073' },
      })
    }
  })

  it('keeps the token until 5 minutes before it expires, then asks for a new one', async () => {
    const { github, token, later } = tokensOf()
    await token()
    later(EXPIRES - T0 - 5 * 60_000 - 1)
    await token()
    expect(github.calls).toHaveLength(2)
    later(1)
    await token()
    expect(github.calls.map(call => call.method)).toEqual(['GET', 'POST', 'POST'])
  })

  it('asks for one token when two lookups start at the same time', async () => {
    const { github, token } = tokensOf()
    await Promise.all([token(), token()])
    expect(github.calls).toHaveLength(2)
  })

  it('fails when GitHub fails, keeps no token, and asks again at the next call', async () => {
    const { github, token } = tokensOf()
    github.org.failing = 401
    await expect(token()).rejects.toThrow(
      'GitHub answered 401 to GET /orgs/Ember-Workbench/installation',
    )
    github.org.failing = undefined
    expect(await token()).toBe(INSTALLATION_TOKEN)
  })

  it('fails with the names of the settings, and no call, when the app has no ID or key', async () => {
    for (const options of [
      { appId: undefined },
      { appId: 'kiln-github' },
      { privateKey: undefined },
      { privateKey: '' },
    ]) {
      const { github, token } = tokensOf(options)
      await expect(token()).rejects.toThrow(
        'The server has no KILN_APP_ID or no KILN_PRIVATE_KEY, so it reads no role from GitHub',
      )
      expect(github.calls).toEqual([])
    }
  })

  it('reads a key with \\n in place of each line end', async () => {
    const { token } = tokensOf({ privateKey: PEM.replace(/\n/g, '\\n') })
    expect(await token()).toBe(INSTALLATION_TOKEN)
  })

  it('names no part of a body that is not JSON, so no token goes into an error', async () => {
    const token = installationTokens({
      appId: '6090073',
      privateKey: PEM,
      org: ORG,
      apiUrl: GITHUB_API,
      fetch: (async (input: string | URL | Request) =>
        String(input).endsWith('/installation')
          ? new Response(JSON.stringify({ id: INSTALLATION_ID }), { status: 200 })
          : new Response(`{"token":"${INSTALLATION_TOKEN}","expires_at":`, {
              status: 201,
            })) as typeof fetch,
      now: () => T0,
    })
    const error = await token().catch((caught: unknown) => String(caught))
    expect(error).toBe(
      `Error: GitHub gave a body that is not JSON to POST /app/installations/${INSTALLATION_ID}/access_tokens`,
    )
  })

  it('never puts the key or the token in an error', async () => {
    const { github, token, later } = tokensOf()
    expect(await token()).toBe(INSTALLATION_TOKEN)
    // The held token expired, and GitHub does not give the next one.
    later(EXPIRES - T0)
    github.org.failing = 500
    const error = await token().catch((caught: unknown) => String(caught))
    expect(error).toContain('GitHub answered 500 to POST')
    expect(error).not.toContain(PEM.slice(40, 80))
    expect(error).not.toContain(INSTALLATION_TOKEN)
  })
})
