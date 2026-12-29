// The Access pages of Benchdog with KILN_ROLES=benchdog: an owner of Kiln gives and removes the
// roles. The rules are in the server, because the dashboard only sends the requests. The org is
// the fake GitHub API of github-org.ts, and the grants are in a PGlite.
import type { PGlite } from '@electric-sql/pglite'
import { verifyAuthzAuditChain, type AuthzStore, type Grant } from '@benchdog-ts/authz'
import { beforeEach, describe, expect, it } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { createApp } from '../src/app.ts'
import { orgRoles, rolesSource } from '../src/org-roles.ts'
import { Role } from '../src/policy.ts'
import { createSession } from '../src/sessions.ts'
import { fakeGitHub, GITHUB_API, INSTALLATION_TOKEN, ORG } from './github-org.ts'
import { addMembers, ENV, grantStoreOn, migratedDatabase, serverDeps, T0 } from './support.ts'

const PUBLIC = 'https://kiln-api.ember-workbench.dev'

describe('the Access pages with KILN_ROLES=benchdog', () => {
  let db: KilnDatabase
  let pglite: PGlite
  let store: AuthzStore
  beforeEach(async () => {
    ;({ db, pglite } = await migratedDatabase())
    store = grantStoreOn(pglite)
  }, 30_000)

  function server(members = ['OctoCat', 'dee'], more: Record<string, string> = {}) {
    const github = fakeGitHub({ owners: ['Joe'], members, pending: ['pat'] })
    const org = orgRoles({
      org: ORG,
      kilnPrefix: 'kiln-',
      benchdogPrefix: 'benchdog-',
      apiUrl: GITHUB_API,
      token: async () => INSTALLATION_TOKEN,
      fetch: github.fetch,
      now: () => T0,
    })
    const { deps } = serverDeps(db, [], {
      ...ENV,
      KILN_PUBLIC_URL: PUBLIC,
      KILN_ROLES: 'benchdog',
      ...more,
    })
    const app = createApp({
      ...deps,
      grants: rolesSource('benchdog', org, store),
      accessStore: { store, org },
    })
    const call = async (login: string, method: string, path: string, body?: unknown) => {
      const { session } = await createSession(db, { login, node_id: `U_${login}` }, T0)
      const res = await app.fetch(
        new Request(`${PUBLIC}${path}`, {
          method,
          headers: { authorization: `Bearer ${session}`, 'content-type': 'application/json' },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      )
      return { status: res.status, body: (await res.json()) as Record<string, unknown> }
    }
    const write = (login: string, path: string, grant: object) =>
      call(login, 'POST', `/benchdog/api/authz${path}`, { grant, reason: 'Change the access' })
    return {
      github,
      call,
      give: (grant: object, by = 'Joe') => write(by, '/grants', grant),
      revoke: (grant: object, by = 'Joe') => write(by, '/grants/revoke', grant),
      read: (path: string, by = 'Joe') => call(by, 'GET', `/benchdog/api/authz${path}`),
    }
  }

  it('lets an owner give a role: it applies at once, and the audit log has the owner', async () => {
    const { give, call } = server()
    await addMembers(db, [{ team: 'KLN', login: 'x' }])
    expect((await call('OctoCat', 'GET', '/teams')).body).toEqual({ teams: [] })
    const given = await give({ subject: 'OctoCat', role: Role.TeamMember, tenant: 'KLN' })
    expect(given.status).toBe(201)
    expect(await store.list()).toEqual([
      { subject: 'octocat', role: 'team-member', effect: 'allow', tenant: 'KLN' },
    ])
    expect((await call('OctoCat', 'GET', '/teams')).body).toEqual({ teams: ['KLN'] })
    const audit = await store.auditLog()
    expect(audit.map(entry => [entry.action, entry.actor.id, entry.reason])).toEqual([
      ['authz.grant.create', 'Joe', 'Change the access'],
    ])
    expect((await verifyAuthzAuditChain(audit)).valid).toBe(true)
    // The same grant again changes nothing.
    expect((await give({ subject: 'octocat', role: Role.TeamMember, tenant: 'KLN' })).status).toBe(
      200,
    )
    expect((await store.auditLog()).length).toBe(1)
  })

  it('applies a role at once to a person who had a session before they joined the org', async () => {
    const { give, call, github } = server()
    expect((await call('newt', 'GET', '/operate')).status).toBe(403)
    github.org.members = ['newt']
    expect((await give({ subject: 'newt', role: Role.Owner })).status).toBe(201)
    expect((await call('newt', 'GET', '/operate')).status).toBe(200)
  })

  it('lets an owner revoke a role, in each case of the login, also of a person who left', async () => {
    const { give, revoke, call, github } = server()
    await give({ subject: 'octocat', role: Role.Owner })
    expect((await call('OctoCat', 'GET', '/operate')).status).toBe(200)
    expect((await revoke({ subject: 'OctoCat', role: Role.Owner })).status).toBe(200)
    expect((await call('OctoCat', 'GET', '/operate')).status).toBe(403)
    await give({ subject: 'dee', role: Role.Viewer })
    github.org.members = []
    expect((await revoke({ subject: 'dee', role: Role.Viewer })).status).toBe(200)
    expect(await store.list()).toEqual([])
    expect((await revoke({ subject: 'dee', role: Role.Viewer })).status).toBe(404)
  })

  it('refuses a wrong grant with a title that the dashboard shows, and writes nothing', async () => {
    const { give } = server()
    const cases: [object, RegExp][] = [
      [
        { subject: 'mallory', role: Role.Viewer },
        /mallory is not an active member of the GitHub org/,
      ],
      [{ subject: 'pat', role: Role.Viewer }, /pat is not an active member/],
      [{ subject: 'dee', role: Role.Service }, /only for the server/],
      [{ subject: 'Kiln:Server', role: Role.Owner }, /only for the server/],
      [{ subject: 'dee', role: 'ownr' }, /no role "ownr"/],
      [{ subject: 'dee', role: 'constructor' }, /no role "constructor"/],
      [{ subject: 'dee', role: Role.Owner, tenant: 'KLN' }, /Only a team role has a tenant/],
      [{ subject: 'dee', role: Role.Viewer, tenant: 'production' }, /Only a team role/],
      [{ subject: 'dee', role: Role.TeamMember, tenant: 'kln' }, /key of the team/],
      [
        { subject: 'dee', role: Role.TeamMember, resource: { kind: 'flag', id: 'x' } },
        /not to one resource/,
      ],
    ]
    for (const [grant, title] of cases) {
      const res = await give(grant)
      expect([grant, res.status]).toEqual([grant, 422])
      expect(res.body['title']).toMatch(title)
      expect(res.body['error']).toBe(res.body['title'])
    }
    expect([await store.list(), await store.auditLog()]).toEqual([[], []])
  })

  it('gives and shows the roles of the apps of KILN_ROLE_APPS, with no tenant', async () => {
    const { give, read } = server(undefined, { KILN_ROLE_APPS: 'notes' })
    expect((await give({ subject: 'dee', role: 'notes-editor' })).status).toBe(201)
    expect((await give({ subject: 'dee', role: 'notes-editor', tenant: 'KLN' })).status).toBe(422)
    expect((await give({ subject: 'dee', role: 'wiki-editor' })).status).toBe(422)
    expect(await store.list()).toMatchObject([{ subject: 'dee', role: 'notes-editor' }])
    expect(JSON.stringify((await read('/roles')).body)).toContain('notes-owner')
  })

  it('refuses a change of a role definition: the guards use the policy of the code', async () => {
    const { call } = server()
    const res = await call('Joe', 'PUT', '/benchdog/api/authz/roles/viewer', {
      permissions: ['*'],
      reason: 'More',
    })
    expect([res.status, res.body['title']]).toEqual([422, 'The code of Kiln has the roles'])
    expect(await store.roles()).toEqual({})
  })

  it('lets only an owner write: a dashboard admin cannot make themselves an owner', async () => {
    const { give, revoke, call } = server()
    await give({ subject: 'dee', role: Role.Admin })
    expect((await call('dee', 'GET', '/benchdog/api/me')).body).toEqual({
      user: { id: 'dee' },
      roles: { production: 'admin' },
    })
    const me = (await call('dee', 'GET', '/benchdog/api/authz/me')).body as {
      permissions: Record<string, string[]>
    }
    expect(me.permissions['production']).not.toContain('authz.grant.write')
    for (const by of ['dee', 'OctoCat', 'mallory']) {
      expect([by, (await give({ subject: by, role: Role.Owner }, by)).status]).toEqual([by, 403])
      expect([by, (await revoke({ subject: 'dee', role: Role.Admin }, by)).status]).toEqual([
        by,
        403,
      ])
    }
    // An owner by a grant can write, and cannot after they leave the org.
    await give({ subject: 'octocat', role: Role.Owner })
    expect((await give({ subject: 'dee', role: Role.Viewer }, 'OctoCat')).status).toBe(201)
    const after = server(['dee'])
    expect((await after.give({ subject: 'dee', role: Role.Editor }, 'OctoCat')).status).toBe(403)
  })

  it('asks GitHub again for the author of each write: a former org owner keeps no access', async () => {
    await store.grant({ subject: 'dee', role: Role.Viewer })
    for (const [write, grant] of [
      ['give', { subject: 'joe', role: Role.Owner }],
      ['revoke', { subject: 'dee', role: Role.Viewer }],
    ] as const) {
      const made = server()
      expect((await made.read('/grants')).status).toBe(200)
      // The org makes Joe a member. The server still has the membership of before in its cache.
      made.github.org.owners = []
      made.github.org.members = ['Joe', 'dee']
      const res = await made[write](grant)
      expect([write, res.status, res.body['title']]).toEqual([
        write,
        403,
        'Only an owner of Kiln gives and removes roles',
      ])
    }
    expect((await store.list()).map(grant => grant.subject)).toEqual(['dee'])
  })

  it('lists each member of the org, and each other person with a grant', async () => {
    const { read } = server()
    await store.grant({ subject: 'gone', role: Role.Viewer })
    await store.grant({ subject: 'octocat', role: Role.Viewer })
    expect((await read('/users')).body).toEqual({
      users: [
        { id: 'dee', name: 'dee' },
        { id: 'gone', name: 'gone (not in the org)' },
        { id: 'joe', name: 'Joe (org owner)' },
        { id: 'octocat', name: 'OctoCat' },
      ],
    })
    expect(((await read('/grants')).body['grants'] as Grant[]).map(g => g.subject).sort()).toEqual([
      'gone',
      'octocat',
    ])
  })

  it('shows the real access: none for a person not in the org, and owner for an org owner', async () => {
    const { read, call } = server()
    await store.grant({ subject: 'gone', role: Role.Owner })
    await store.grant({ subject: 'joe', role: Role.Owner, effect: 'deny' })
    const rolesOf = async (login: string) =>
      (await read(`/subjects/${login}/effective`)).body['roles']
    expect(await rolesOf('gone')).toEqual([])
    expect(await rolesOf('joe')).toEqual(['admin', 'owner', 'team-admin'])
    const explain = await call('Joe', 'POST', '/benchdog/api/authz/explain', {
      subject: 'gone',
      action: 'read',
      resource: { kind: 'kiln.operate' },
    })
    expect(explain.body).toMatchObject({ allow: false, reason: 'NO_MATCH' })
  })

  it('writes nothing when GitHub does not answer', async () => {
    const { give, github } = server()
    await give({ subject: 'dee', role: Role.Viewer })
    github.org.failing = 502
    const res = await give({ subject: 'octocat', role: Role.Viewer })
    expect([res.status, res.body['title']]).toEqual([
      503,
      'GitHub did not give the roles, so the server refuses access',
    ])
    expect((await store.list()).map(grant => grant.subject)).toEqual(['dee'])
  })

  it('sends the member routes of Kiln to the Access pages of Benchdog', async () => {
    const { call } = server()
    const res = await call('Joe', 'POST', '/teams/KLN/members', { login: 'dee', role: 'member' })
    expect(res).toEqual({
      status: 410,
      body: {
        error: 'Access is managed in Benchdog: an owner gives the roles on the Access pages',
      },
    })
  })
})
