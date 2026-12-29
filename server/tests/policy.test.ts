// The policy of Kiln (plan docs/plans/benchdog-iam.md, D3): each role against each permission,
// with `explain`. Deny by default: a principal with no grant gets NO_MATCH for each permission.
import { MemoryGrantStore, createAuthz, memoryEngine, type Grant } from '@benchdog-ts/authz'
import { DASHBOARD_PERMISSIONS, DASHBOARD_ROLES } from '@benchdog-ts/admin-api'
import { describe, expect, it } from 'vitest'
import {
  KILN_PERMISSIONS,
  KILN_POLICY,
  Role,
  SERVICE_ID,
  servicePrincipal,
  teamGrant,
  userPrincipal,
} from '../src/policy.ts'

const TEAM_PERMISSIONS: Record<string, readonly string[]> = {
  [Role.TeamAdmin]: [
    'kiln.cycle.read',
    'kiln.linear.edit',
    'kiln.livery.read',
    'kiln.livery.write',
    'kiln.member.read',
    'kiln.member.write',
    'kiln.webhook.read',
    'kiln.webhook.write',
  ],
  [Role.TeamMember]: [
    'kiln.cycle.read',
    'kiln.linear.edit',
    'kiln.livery.read',
    'kiln.member.read',
  ],
  // A guest only reads (FR-29): it edits no issue of Linear. It reads the livery of its team.
  [Role.TeamGuest]: ['kiln.cycle.read', 'kiln.livery.read', 'kiln.member.read'],
}

async function decide(grants: Grant[], subject: string, permission: string, tenant?: string) {
  const store = new MemoryGrantStore()
  for (const grant of grants) await store.grant(grant)
  const authz = createAuthz({ engine: memoryEngine(KILN_POLICY, { explain: true }), grants: store })
  const dot = permission.lastIndexOf('.')
  const principal = subject === SERVICE_ID ? servicePrincipal() : userPrincipal(subject)
  return authz.can(principal, permission.slice(dot + 1), {
    kind: permission.slice(0, dot),
    ...(tenant ? { tenant } : {}),
    attributes: {},
  })
}

describe('the policy of Kiln', () => {
  it('names one permission for each guard, as kiln.<resource>.<action>', () => {
    expect([...KILN_PERMISSIONS].sort()).toEqual([
      'kiln.agent.create',
      'kiln.agent.revoke',
      'kiln.cycle.read',
      'kiln.linear.edit',
      'kiln.linear.link',
      'kiln.livery.read',
      'kiln.livery.write',
      'kiln.member.read',
      'kiln.member.write',
      'kiln.operate.read',
      'kiln.operate.write',
      'kiln.team.import',
      'kiln.webhook.read',
      'kiln.webhook.write',
      'kiln.workspace.export',
    ])
  })

  it('gives the owner each Kiln and each dashboard permission, in each tenant', async () => {
    const grants = [{ subject: 'joe', role: Role.Owner }]
    for (const permission of [...KILN_PERMISSIONS, ...DASHBOARD_PERMISSIONS])
      for (const tenant of ['KLN', 'production', undefined]) {
        const decision = await decide(grants, 'joe', permission, tenant)
        expect([permission, decision.allow, decision.policy]).toEqual([
          permission,
          true,
          'role:owner',
        ])
      }
  })

  for (const role of [Role.TeamAdmin, Role.TeamMember, Role.TeamGuest])
    it(`gives ${role} its permissions in its own team only`, async () => {
      const grants = [teamGrant('KLN', 'ana', role.replace('team-', ''))]
      for (const permission of [...KILN_PERMISSIONS, ...DASHBOARD_PERMISSIONS]) {
        const own = await decide(grants, 'ana', permission, 'KLN')
        const expected = TEAM_PERMISSIONS[role]!.includes(permission)
        expect([permission, own.allow]).toEqual([permission, expected])
        expect(own.reason).toBe(expected ? 'ALLOW' : 'NO_MATCH')
        if (expected) expect(own.trace).toContainEqual({ step: 'role', name: role, matched: true })
        const other = await decide(grants, 'ana', permission, 'ENG')
        expect([permission, other.allow, other.reason]).toEqual([permission, false, 'NO_MATCH'])
      }
    })

  for (const role of [Role.Admin, Role.Approver, Role.Editor, Role.Viewer])
    it(`gives the dashboard role ${role} the permissions of Benchdog in each environment, and no Kiln permission`, async () => {
      // The teams benchdog-* of the GitHub org give these grants, with no tenant.
      const grants = [{ subject: 'dee', role }]
      for (const permission of [...KILN_PERMISSIONS, ...DASHBOARD_PERMISSIONS])
        for (const tenant of ['production', 'development']) {
          const decision = await decide(grants, 'dee', permission, tenant)
          expect([permission, tenant, decision.allow]).toEqual([
            permission,
            tenant,
            (DASHBOARD_ROLES[role] as readonly string[]).includes(permission) &&
              // Only an owner writes a grant, so an admin cannot make themselves an owner.
              !['authz.grant.write', 'authz.role.write'].includes(permission),
          ])
        }
      expect((await decide(grants, 'dee', 'kiln.cycle.read', 'KLN')).allow).toBe(false)
    })

  it('gives each Lumberyard role its one permission, and an owner of Kiln each one', async () => {
    const permissions = ['lumberyard.owner', 'lumberyard.editor', 'lumberyard.member']
    for (const permission of permissions) {
      const role = permission.replace('.', '-')
      const allowed = []
      for (const asked of [...permissions, ...KILN_PERMISSIONS, ...DASHBOARD_PERMISSIONS])
        if ((await decide([{ subject: 'lee', role }], 'lee', asked)).allow) allowed.push(asked)
      expect([role, allowed]).toEqual([role, [permission]])
      const owner = [{ subject: 'joe', role: Role.Owner }]
      expect((await decide(owner, 'joe', permission)).allow).toBe(true)
    }
  })

  it('gives a team role with no tenant its permissions in each team: the role of kiln-members', async () => {
    const grants = [{ subject: 'bo', role: Role.TeamMember }]
    for (const team of ['KLN', 'ENG', 'OPS'])
      for (const permission of KILN_PERMISSIONS)
        expect([team, permission, (await decide(grants, 'bo', permission, team)).allow]).toEqual([
          team,
          permission,
          TEAM_PERMISSIONS[Role.TeamMember]!.includes(permission),
        ])
  })

  it('gives the service role the flag routes of the dashboard, and no authz.* permission', async () => {
    const grants = [{ subject: SERVICE_ID, role: Role.Service }]
    const allowed = ['flag.read', 'flag.write', 'flag.kill', 'audit.read']
    for (const permission of [...KILN_PERMISSIONS, ...DASHBOARD_PERMISSIONS]) {
      const decision = await decide(grants, SERVICE_ID, permission, 'production')
      expect([permission, decision.allow]).toEqual([permission, allowed.includes(permission)])
    }
    expect(KILN_POLICY.roles[Role.Service]!.permissions.some(p => p.startsWith('authz'))).toBe(
      false,
    )
    for (const permission of [
      'authz.read',
      'authz.role.write',
      'authz.grant.write',
      'authz.approve',
    ])
      expect((await decide(grants, SERVICE_ID, permission, 'production')).allow).toBe(false)
  })

  it('denies by default: no grant gives NO_MATCH, with an empty trace', async () => {
    for (const permission of [...KILN_PERMISSIONS, ...DASHBOARD_PERMISSIONS, 'authz.read']) {
      const decision = await decide([], 'mallory', permission, 'KLN')
      expect(decision).toEqual({ allow: false, reason: 'NO_MATCH', trace: [] })
    }
  })

  it('gives a deny grant the last word over an owner grant', async () => {
    const grants: Grant[] = [
      { subject: 'joe', role: Role.Owner },
      { subject: 'joe', role: Role.Owner, effect: 'deny' },
    ]
    expect((await decide(grants, 'joe', 'kiln.operate.read')).allow).toBe(false)
  })

  it('maps each role of a team to its grant, and an unknown role to a member', () => {
    expect(teamGrant('KLN', 'ana', 'admin')).toEqual({
      subject: 'ana',
      role: 'team-admin',
      tenant: 'KLN',
    })
    expect(teamGrant('KLN', 'bo', 'guest').role).toBe('team-guest')
    expect(teamGrant('KLN', 'cy', 'member').role).toBe('team-member')
    expect(teamGrant('KLN', 'cy', 'king').role).toBe('team-member')
  })
})
