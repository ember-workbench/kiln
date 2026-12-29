// GET /service/roles/:login?app=<app> (ADR 0015): another service asks for the roles of a person in
// its own app. It answers `{ login, app, roles }` with the full role names of the policy, such as
// `<app>-editor`, and an empty list for a login with no role.
//
// The caller sends the secret of its app (KILN_ROLE_APP_SECRETS) as a bearer token. The roles are
// the effective roles behind the GitHub org, never the stored grants.
import { effectiveRoles, type Grant } from '@benchdog-ts/authz'
import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { bearerOf, tokenMatches, type Access } from './access.ts'
import { isLogin } from './host-token.ts'
import { appRoles, Role } from './policy.ts'

/** The app of a secret, or null. It compares each secret, so the time does not tell which one. */
function callerOf(secrets: ReadonlyMap<string, string>, given: string): string | null {
  let caller: string | null = null
  for (const [app, secret] of secrets) if (tokenMatches(given, secret)) caller = app
  return caller
}

export function serviceRoleRoutes(
  app: Hono,
  options: { access: Access; secrets: ReadonlyMap<string, string> },
): void {
  const { access, secrets } = options

  /** The effective roles of a login in one app. */
  const rolesOf = async (login: string, name: string): Promise<string[]> => {
    // No other name is a person, so do not send it to GitHub.
    if (!isLogin(login)) return []
    const held = await access.grants.grantsFor(login)
    const owner = effectiveRoles({ id: login }, [], held, {}).includes(Role.Owner)
    const names = appRoles(name)
    // An owner of Kiln has each permission of the app (`policy.ts`), and the server ignores the
    // stored grants of an org owner. So this grant is their way into the app.
    const all: Grant[] = owner ? [...held, { subject: login, role: names[0] }] : held
    return effectiveRoles({ id: login }, [], all, {}).filter(role => names.includes(role))
  }

  app.get('/service/roles/:login', async c => {
    const caller = callerOf(secrets, bearerOf(c.req.raw) ?? '')
    if (caller === null) throw new HTTPException(401, { message: 'Send the secret of your app' })
    const asked = c.req.queries('app') ?? []
    if (asked.length !== 1 || asked[0] !== caller)
      throw new HTTPException(403, { message: 'An app reads only its own roles' })
    const login = c.req.param('login')
    const roles = await rolesOf(login, caller)
    return c.json({ login, app: caller, roles }, 200, { 'cache-control': 'no-store' })
  })
}
