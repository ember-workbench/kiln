// A fake host app: an ES256 key pair, its key set at /.well-known/jwks.json, and the tokens that
// its gateway signs. `serve` puts the key set in the place of the global `fetch`, because the
// check of the token (`jose`) reads that one. No test calls the network.
import { createHmac, createSign, generateKeyPairSync, type KeyObject } from 'node:crypto'
import { vi } from 'vitest'

export const HOST = 'https://host.example'
export const JWKS_URL = `${HOST}/.well-known/jwks.json`

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

export interface HostKey {
  kid: string
  privateKey: KeyObject
  /** The public key as a JWK. */
  jwk: object
}

export function hostKey(kid: string): HostKey {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig' }
  return { kid, privateKey, jwk }
}

/** A JWT with an ES256 signature: https://www.rfc-editor.org/rfc/rfc7518#section-3.4 */
export function sign(claims: object, key: HostKey, header: object = {}): string {
  const data = `${b64({ alg: 'ES256', typ: 'JWT', kid: key.kid, ...header })}.${b64(claims)}`
  const signature = createSign('SHA256')
    .update(data)
    .sign({ key: key.privateKey, dsaEncoding: 'ieee-p1363' }, 'base64url')
  return `${data}.${signature}`
}

/** A JWT with an HS256 signature: the secret is a text that everybody can read (the public key). */
export function signHmac(claims: object, kid: string, secret: string): string {
  const data = `${b64({ alg: 'HS256', typ: 'JWT', kid })}.${b64(claims)}`
  return `${data}.${createHmac('sha256', secret).update(data).digest('base64url')}`
}

/** A JWT with no signature. */
export const unsigned = (claims: object) => `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`

/** The claims of a token for a login, as the contract of the host app gives them. */
export function claimsOf(login: string, nowMs = Date.now(), more: object = {}) {
  const iat = Math.floor(nowMs / 1000)
  return {
    iss: HOST,
    aud: 'kiln',
    sub: 'gh:583231',
    login,
    node_id: `U_${login}`,
    name: 'The Octocat',
    avatar_url: 'https://avatars.githubusercontent.com/u/583231',
    iat,
    exp: iat + 60,
    ...more,
  }
}

export function hostApp() {
  const state: { keys: HostKey[]; failing: Error | number | null; reads: string[] } = {
    keys: [hostKey('key-1')],
    failing: null,
    reads: [],
  }
  return {
    state,
    /** The key set at the global `fetch`. Undo it with `vi.unstubAllGlobals()`. */
    serve() {
      vi.stubGlobal('fetch', async (input: string | URL | Request) => {
        const url = input instanceof Request ? input.url : String(input)
        state.reads.push(url)
        if (url !== JWKS_URL) throw new Error(`no answer for ${url}`)
        if (state.failing instanceof Error) throw state.failing
        if (state.failing !== null) return new Response('no', { status: state.failing })
        return Response.json({ keys: state.keys.map(key => key.jwk) })
      })
    },
    token: (login: string, more: object = {}) =>
      sign(claimsOf(login, Date.now(), more), state.keys[0]!),
  }
}
