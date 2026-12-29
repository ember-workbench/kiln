// The Access pages of Benchdog with KILN_ROLES=benchdog: an owner of Kiln gives and removes the
// roles there. This store is around the table `benchdog_authz_grants`, and it has the rules of a
// grant, because the dashboard and each other client only send requests.
//
// It gives the STORED grants, so an owner can revoke the grant of a person who left the org. The
// guards and the Effective view read the grants behind the org (`benchdogRoles`), never these.
import type { AuthzStore, Grant, Policy, StoreAuditInput } from '@benchdog-ts/authz'
import { HTTPException } from 'hono/http-exception'
import { PREFIX } from '@kiln/tracker'
import type { Access } from './access.ts'
import type { OrgRoles } from './org-roles.ts'
import { Role, SERVICE_ID, TEAM_ROLES } from './policy.ts'

export interface AccessStore {
  /** The table of the grants (`pgAuthzStore`). */
  store: AuthzStore
  org: Pick<OrgRoles, 'isMember' | 'membership' | 'members' | 'invalidate'>
}

/** The message of a member route of Kiln: the Access pages write the roles. */
export const ACCESS_IN_BENCHDOG =
  'Access is managed in Benchdog: an owner gives the roles on the Access pages'

const refuse = (message: string): never => {
  throw new HTTPException(422, { message })
}

/** GitHub ignores the case of a login, and Benchdog compares the subject exactly. */
const stored = (grant: Grant): Grant => ({ ...grant, subject: grant.subject.toLowerCase() })

/** Refuses a grant that no guard reads, or that a person must not have. */
async function checkGrant(grant: Grant, org: AccessStore['org'], policy: Policy): Promise<void> {
  if (grant.subject === SERVICE_ID || grant.role === Role.Service)
    refuse('This role is only for the server, and it has no grant')
  if (!Object.hasOwn(policy.roles, grant.role)) refuse(`Kiln has no role "${grant.role}"`)
  if (grant.resource) refuse('A role applies to one team or to all, not to one resource')
  if (grant.tenant !== undefined) {
    if (!(TEAM_ROLES as readonly string[]).includes(grant.role))
      refuse('Only a team role has a tenant: leave the tenant empty')
    if (!PREFIX.test(grant.tenant)) refuse('The tenant is the key of the team, such as KLN')
  }
  if (!(await org.isMember(grant.subject)))
    refuse(`${grant.subject} is not an active member of the GitHub org`)
}

/**
 * The grants for the Access pages: the list, and each write with its rules. `isOwner` reads the
 * access that applies now, and `policy` has each role that a grant can name.
 */
export function managedStore(
  { store, org }: AccessStore,
  { isOwner, policy }: Pick<Access, 'isOwner' | 'policy'>,
): AuthzStore {
  // The guard of the route can use a membership of up to 4 minutes ago. A grant stays, so a former
  // owner must not write one in that time: ask GitHub again.
  const checkAuthor = async (audit: StoreAuditInput | undefined) => {
    const author = audit?.actor.id
    if (author) org.invalidate(author)
    if (!author || !(await isOwner(author)))
      throw new HTTPException(403, { message: 'Only an owner of Kiln gives and removes roles' })
  }
  const inCode = async () => refuse('The code of Kiln has the roles')
  return {
    // The subject comes back as asked: Benchdog finds the grant to revoke by an exact compare.
    grantsFor: async subject =>
      (await store.grantsFor(subject.toLowerCase())).map(grant => ({ ...grant, subject })),
    async grant(given, audit) {
      await checkAuthor(audit)
      const grant = stored(given)
      await checkGrant(grant, org, policy)
      await store.grant(grant, audit)
      // The role applies now, also when the server saw this person before they were a member.
      org.invalidate(grant.subject)
    },
    async revoke(grant, audit) {
      await checkAuthor(audit)
      await store.revoke(stored(grant), audit)
    },
    list: () => store.list(),
    auditLog: () => store.auditLog(),
    // The guards use the policy of the code, so a role of the store has no effect.
    roles: async () => ({}),
    putRole: inCode,
    deleteRole: inCode,
  }
}

/**
 * The people of the Users page: each member of the org, and each other login with a grant. The
 * id is in lower case, as in the grants: the page compares the two exactly.
 */
export async function accessUsers({ store, org }: AccessStore) {
  const [members, grants] = await Promise.all([org.members(), store.list()])
  const label = (login: string, role: 'admin' | 'member' | null) =>
    role === 'admin' ? `${login} (org owner)` : role ? login : `${login} (not in the org)`
  const names = new Map(members.map(m => [m.login.toLowerCase(), label(m.login, m.role)]))
  for (const { subject } of grants)
    if (!names.has(subject)) names.set(subject, label(subject, await org.membership(subject)))
  return [...names].sort(([a], [b]) => a.localeCompare(b)).map(([id, name]) => ({ id, name }))
}
