// The policy of Benchdog Authz for Kiln (plan docs/plans/benchdog-iam.md, D3, and the ADR "Kiln
// checks access with Benchdog Authz"). One policy holds the permissions of Kiln's own routes and
// the permissions of the Benchdog dashboard (ADR 0105 of Benchdog).
//
// - `owner` has no tenant: each Kiln permission and each dashboard permission.
// - `team-admin`, `team-member` and `team-guest` have the team key as the tenant.
// - `kiln-server` is the role of the service token: the flag routes of the dashboard, and no
//   `authz.*` permission.
// - `admin`, `approver`, `editor` and `viewer` are the dashboard roles of Benchdog (ADR 0105 of
//   Benchdog), with no tenant: each environment. They give no Kiln permission, and only an
//   `owner` writes a grant.
// - `lumberyard-owner`, `lumberyard-editor` and `lumberyard-member` have no tenant, and one
//   permission each. `policyWith` adds the same three roles for each app of KILN_ROLE_APPS (ADR
//   0015).
//
// The roles of a person come from the source that KILN_ROLES selects (`org-roles.ts`): the teams
// of the GitHub org, or the grants of Benchdog behind the org.
//
// A principal with no grant gets NO_MATCH: deny by default. A deny grant wins (SPEC 11.4).
import { DASHBOARD_ROLES } from '@benchdog-ts/admin-api'
import {
  effectiveRoles,
  type GrantStore,
  type Grant,
  type Policy,
  type Principal,
  type StoreAuditInput,
} from '@benchdog-ts/authz'

/** The roles of the policy. */
export const Role = {
  Owner: 'owner',
  TeamAdmin: 'team-admin',
  TeamMember: 'team-member',
  TeamGuest: 'team-guest',
  Service: 'kiln-server',
  /** The dashboard roles of Benchdog. */
  Admin: 'admin',
  Approver: 'approver',
  Editor: 'editor',
  Viewer: 'viewer',
  /** The roles of Lumberyard. Lumberyard asks this server for the role of a person. */
  LumberyardOwner: 'lumberyard-owner',
  LumberyardEditor: 'lumberyard-editor',
  LumberyardMember: 'lumberyard-member',
} as const
export type Role = (typeof Role)[keyof typeof Role]

/**
 * The permissions of Kiln, one for each guard of a route. The kind of the resource is the part
 * before the last dot, and the action is the part after it.
 */
export const Permission = {
  /** GET /operate. */
  OperateRead: 'kiln.operate.read',
  /** POST /operate/flags/:key/:control. */
  OperateWrite: 'kiln.operate.write',
  /** GET /export. */
  WorkspaceExport: 'kiln.workspace.export',
  /** POST /teams/:team/agents. */
  AgentCreate: 'kiln.agent.create',
  /** POST /teams/:team/agents/:name/revoke. */
  AgentRevoke: 'kiln.agent.revoke',
  /** POST /teams/:team/linear. */
  LinearLink: 'kiln.linear.link',
  /** POST /teams/:team/linear/issues/:id. */
  LinearEdit: 'kiln.linear.edit',
  /** POST /teams/:team/import. */
  TeamImport: 'kiln.team.import',
  /** GET /cycles?team=. */
  CycleRead: 'kiln.cycle.read',
  /** GET /teams/:team/members. */
  MemberRead: 'kiln.member.read',
  /** POST /teams/:team/members and POST /teams/:team/members/:login/remove. */
  MemberWrite: 'kiln.member.write',
  /** GET /team/livery (TP-9): the livery of a team, for each role of the team. */
  LiveryRead: 'kiln.livery.read',
  /** PUT /team/livery (TP-9): the White label screen of an admin. */
  LiveryWrite: 'kiln.livery.write',
  /** GET /teams/:team/webhooks. */
  WebhookRead: 'kiln.webhook.read',
  /** POST /teams/:team/webhooks and POST /teams/:team/webhooks/:id/remove. */
  WebhookWrite: 'kiln.webhook.write',
} as const
export type Permission = (typeof Permission)[keyof typeof Permission]

export const KILN_PERMISSIONS: readonly Permission[] = Object.values(Permission)

/** Each role of a team reads its members, its cycles and its livery. */
const TEAM_READ: Permission[] = [Permission.CycleRead, Permission.MemberRead, Permission.LiveryRead]
/** An admin and a member also edit the issues of Linear. A guest only reads (FR-29). */
const TEAM_WRITE: Permission[] = [...TEAM_READ, Permission.LinearEdit]

export const KILN_POLICY: Policy = {
  roles: {
    [Role.Owner]: {
      description: 'An owner of Kiln: each permission of Kiln, Benchdog and Lumberyard',
      permissions: [
        'kiln.*',
        'flag.*',
        'approval.*',
        'audit.*',
        'segment.*',
        'authz.*',
        'observe.*',
        'lumberyard.*',
      ],
    },
    [Role.TeamAdmin]: {
      description: 'An admin of the team of the tenant',
      permissions: [
        ...TEAM_WRITE,
        Permission.MemberWrite,
        Permission.LiveryWrite,
        Permission.WebhookRead,
        Permission.WebhookWrite,
      ],
    },
    [Role.TeamMember]: {
      description: 'A member of the team of the tenant',
      permissions: TEAM_WRITE,
    },
    // A guest only reads (FR-29). The tracker keeps the write rules of a guest in the team
    // document too.
    [Role.TeamGuest]: {
      description: 'A guest of the team of the tenant: it only reads',
      permissions: TEAM_READ,
    },
    [Role.Service]: {
      description: 'The Kiln server itself (KILN_BENCHDOG_TOKEN): no authz permission',
      permissions: ['flag.read', 'flag.write', 'flag.kill', 'audit.read'],
    },
    ...Object.fromEntries(
      (
        [
          [Role.Admin, 'The dashboard role admin: it gives no role to a person'],
          [Role.Approver, 'The dashboard role approver'],
          [Role.Editor, 'The dashboard role editor'],
          [Role.Viewer, 'The dashboard role viewer'],
        ] as const
      ).map(([role, description]) => [
        role,
        {
          description,
          // Only an owner writes a grant. If not, an admin can make themselves an owner.
          permissions: DASHBOARD_ROLES[role].filter(
            permission => permission !== 'authz.grant.write' && permission !== 'authz.role.write',
          ),
        },
      ]),
    ),
    [Role.LumberyardOwner]: {
      description: 'An owner of Lumberyard',
      permissions: ['lumberyard.owner'],
    },
    [Role.LumberyardEditor]: {
      description: 'An editor of Lumberyard',
      permissions: ['lumberyard.editor'],
    },
    [Role.LumberyardMember]: {
      description: 'A member of Lumberyard: it reads and writes comments',
      permissions: ['lumberyard.member'],
    },
  },
  rules: [],
}

/** An app whose roles are in the policy of the code. It can have a secret of KILN_ROLE_APP_SECRETS. */
export const LUMBERYARD = 'lumberyard'

/** The name of an app: it is a part of each role name and of each permission. */
const APP_NAME = /^[a-z][a-z0-9-]{0,31}$/

/** The names of the three roles of an app, with the owner first. */
export const appRoles = (app: string): [owner: string, editor: string, member: string] => [
  `${app}-owner`,
  `${app}-editor`,
  `${app}-member`,
]

/**
 * The policy of Kiln with the roles of the apps of KILN_ROLE_APPS (ADR 0015): `<app>-owner`,
 * `<app>-editor` and `<app>-member`, with one permission each. An owner of Kiln has each one, as
 * for Lumberyard. It throws for a name that collides with a role or with a permission of the
 * policy, because the app then gives or takes access that is not its own.
 */
export function policyWith(apps: readonly string[]): Policy {
  const roles = { ...KILN_POLICY.roles }
  const owner = roles[Role.Owner]!
  const kinds = new Set(
    Object.values(roles).flatMap(role => role.permissions.map(name => name.split('.')[0]!)),
  )
  for (const [index, app] of apps.entries()) {
    // The error does not show the entry: it can be a secret in the wrong setting.
    if (!APP_NAME.test(app))
      throw new Error(
        `entry ${index + 1} is not an app name: 1 to 32 lower case letters, digits and -`,
      )
    if (kinds.has(app) || [app, ...appRoles(app)].some(role => Object.hasOwn(roles, role)))
      throw new Error(`The app name "${app}" collides with a role or a permission of Kiln`)
    kinds.add(app)
    const [ownerRole, editorRole, memberRole] = appRoles(app)
    roles[ownerRole] = { description: `An owner of ${app}`, permissions: [`${app}.owner`] }
    roles[editorRole] = { description: `An editor of ${app}`, permissions: [`${app}.editor`] }
    roles[memberRole] = { description: `A member of ${app}`, permissions: [`${app}.member`] }
  }
  roles[Role.Owner] = {
    ...owner,
    permissions: [...owner.permissions, ...apps.map(app => `${app}.*`)],
  }
  return { ...KILN_POLICY, roles }
}

/** The principal id of the service token (D4). */
export const SERVICE_ID = 'kiln:server'

/** The principal of a GitHub login. The roles come from the grants only. */
export const userPrincipal = (login: string): Principal => ({
  id: login,
  kind: 'user',
  roles: [],
  attributes: {},
})

/** The principal of the service token. Its role comes from the claim, not from a grant. */
export const servicePrincipal = (): Principal => ({
  id: SERVICE_ID,
  kind: 'service',
  roles: [Role.Service],
  attributes: {},
})

const TEAM_ROLE: Record<string, Role> = {
  admin: Role.TeamAdmin,
  member: Role.TeamMember,
  guest: Role.TeamGuest,
}
export const TEAM_ROLES: readonly Role[] = Object.values(TEAM_ROLE)

/** The roles that write the issue texts of a team (FR-29). A guest only reads. */
export const WRITER_ROLES: readonly Role[] = [Role.Owner, Role.TeamAdmin, Role.TeamMember]

/**
 * The effective roles of `login` in `team`: the grants in the tenant and the grants with no
 * tenant. A deny grant removes its role. With no grant, the list is empty (fail closed).
 */
export async function rolesIn(
  grants: Pick<GrantStore, 'grantsFor'>,
  team: string,
  login: string,
): Promise<string[]> {
  return effectiveRoles({ id: login }, [], await grants.grantsFor(login), { tenant: team })
}

/** True when `roles` has one of `wanted`. */
export const hasRole = (roles: readonly string[], wanted: readonly Role[]): boolean =>
  wanted.some(role => roles.includes(role))

/** The grant of a role of a team (`admin`, `member`, `guest`). Another role is a member. */
export const teamGrant = (team: string, login: string, role: string): Grant => ({
  subject: login,
  role: TEAM_ROLE[role] ?? Role.TeamMember,
  tenant: team,
})

/** The audit of the copy of `kiln_team_members` into grants. */
export const MIGRATION_AUDIT: StoreAuditInput = {
  actor: { id: 'kiln:migration' },
  source: 'code',
  reason: 'Copy of kiln_team_members',
}

/** The audit of the removal of the grants of before KILN_ROLES. */
export const OLD_GRANTS_AUDIT: StoreAuditInput = {
  actor: { id: 'kiln:migration' },
  source: 'code',
  reason: 'A grant of before the GitHub org teams (ADR 0014)',
}
