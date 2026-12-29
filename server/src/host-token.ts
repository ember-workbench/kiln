// The token of a host app (ADR 0015). The server of the host app signs a person in, then calls
// this server through a gateway with a JWT in `Authorization: Bearer`:
//
// - ES256, with a `kid`. The keys are at `<iss>/.well-known/jwks.json` (no discovery document).
// - `iss`: KILN_HOST_ISSUER. `aud`: `kiln`, also for the Benchdog API, because this server has it.
// - `sub`: `gh:<GitHub ID>`. `login`: the GitHub login, and `node_id`. `exp` is 60 seconds after `iat`.
//
// Kiln takes only the person from the token. It has no role: a role claim has no effect, and the
// roles come from the source of KILN_ROLES as for each other sign-in. No token goes into a log.
import type { Principal } from '@benchdog-ts/authz'
import { oidcIdentity } from '@benchdog-ts/identity-oidc'
import { HTTPException } from 'hono/http-exception'
import type { KilnUser } from './sessions.ts'

/** The one audience of the tokens for this server. */
export const HOST_AUDIENCE = 'kiln'
/** The life of a host token. */
export const HOST_TOKEN_SECONDS = 60

/** `<header>.<payload>.<signature>`. A Kiln session and a room token have no dot. */
const JWT = /^[\w-]+\.[\w-]+\.[\w-]*$/
export const isJwt = (token: string): boolean => JWT.test(token)

/**
 * A GitHub login. A name with a colon is a principal of this server (`kiln:server`,
 * `agent:<name>`), so a token must never give one.
 */
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/
export const isLogin = (login: string): boolean => LOGIN.test(login)

const SUBJECT = /^gh:[1-9][0-9]*$/

export interface HostIdentity {
  /**
   * The person of a host token, or null for a token that does not pass. `id` is the login with
   * the case of GitHub. Throws a 503 when the connection to the host fails. A timeout (5 seconds)
   * or an error status of the key set gives null, because `oidcIdentity` does not tell the reason.
   */
  userOf(token: string): Promise<KilnUser | null>
}

/** True for a life of 60 seconds or less. The clock of the host can be 60 seconds fast. */
const livesShort = (iat: unknown, exp: unknown): boolean =>
  typeof iat === 'number' &&
  typeof exp === 'number' &&
  exp - iat <= HOST_TOKEN_SECONDS &&
  iat <= Date.now() / 1000 + HOST_TOKEN_SECONDS

/** The person of the claims, after `jose` checked the signature, `iss`, `aud` and `exp`. */
function personOf(claims: Record<string, unknown>): Principal | null {
  const { aud, sub, login, node_id: nodeId, iat, exp } = claims
  // `jose` accepts a list that has the audience, and a token with no `exp`.
  if (aud !== HOST_AUDIENCE || !livesShort(iat, exp)) return null
  if (typeof sub !== 'string' || !SUBJECT.test(sub)) return null
  if (typeof login !== 'string' || !isLogin(login)) return null
  if (typeof nodeId !== 'string' || nodeId === '') return null
  return { id: login, kind: 'user', roles: [], attributes: { nodeId } }
}

export function hostIdentity(options: {
  /** The origin of the host app (`hostIssuer`). */
  issuer: string
  log: (line: string) => void
}): HostIdentity {
  const identity = oidcIdentity({
    issuer: options.issuer,
    audience: HOST_AUDIENCE,
    jwksUri: `${options.issuer}/.well-known/jwks.json`,
    algorithms: ['ES256'],
    map: personOf,
  })
  return {
    async userOf(token) {
      let person: Principal | null
      try {
        person = await identity.principalFrom({ token })
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'error'
        options.log(`host token: the key set of the host did not load: ${reason}`)
        throw new HTTPException(503, {
          message: 'The host app did not give its keys, so the server refuses access',
        })
      }
      return person ? { id: person.id, nodeId: String(person.attributes['nodeId']) } : null
    },
  }
}
