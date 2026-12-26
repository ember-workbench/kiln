// The Dovetail rooms of the teams: a session joins `team:<KEY>` only when its login has a role of
// the team (Kiln Tracker PRD, "Security and permissions"). The role comes from the teams of the
// GitHub org (ADR "Kiln takes roles from GitHub org teams"). The first tests give the role with a
// grant of the test; the last ones use the fake GitHub API of github-org.ts.
import { beforeEach, describe, expect, it } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { PostgresServerBus } from '@dovetail-ts/server/postgres'
import { orgRoles } from '../src/org-roles.ts'
import { createRooms, roomHooks } from '../src/rooms.ts'
import { createSession } from '../src/sessions.ts'
import { Role, teamGrant } from '../src/policy.ts'
import { fakeGitHub, GITHUB_API, INSTALLATION_TOKEN, ORG } from './github-org.ts'
import { addMembers, migratedDatabase, T0, USER, testGrants } from './support.ts'

describe('the hooks of the rooms', () => {
  let db: KilnDatabase
  let session: string
  beforeEach(async () => {
    db = (await migratedDatabase()).db
    session = (await createSession(db, { login: USER.login, node_id: USER.node_id }, T0)).session
  }, 30_000)

  const hooks = () => roomHooks(db, () => T0, testGrants())
  const octocat = { id: 'octocat', nodeId: USER.node_id }

  it('authenticate a session, and refuse an unknown or empty token', async () => {
    expect(await hooks().authenticate(session)).toEqual(octocat)
    expect(await hooks().authenticate('s_unknown')).toBeNull()
    expect(await hooks().authenticate(undefined)).toBeNull()
  })

  it('let an admin, a member and a guest join and write the room of the team', async () => {
    for (const role of ['admin', 'member', 'guest'] as const) {
      const login = `octo-${role}`
      await addMembers(db, [{ team: 'KLN', login, role }])
      const user = { id: login, nodeId: '' }
      expect(await hooks().authorize(user, 'team:KLN', 'join')).toBe(true)
      expect(await hooks().authorize(user, 'team:KLN', 'write')).toBe(true)
    }
  })

  it('refuse a guest after the revoke of the grant', async () => {
    await addMembers(db, [{ team: 'KLN', login: 'octocat', role: 'guest' }])
    await testGrants().revoke(teamGrant('KLN', 'octocat', 'guest'))
    expect(await hooks().authorize(octocat, 'team:KLN', 'join')).toBe(false)
  })

  it('refuse a member with a deny grant on the team role', async () => {
    await addMembers(db, [{ team: 'KLN', login: 'octocat' }])
    await testGrants().grant({ ...teamGrant('KLN', 'octocat', 'member'), effect: 'deny' })
    expect(await hooks().authorize(octocat, 'team:KLN', 'join')).toBe(false)
  })

  it('refuse a row of kiln_team_members with no grant', async () => {
    await db.insertInto('kiln_team_members').values({ team: 'KLN', login: 'octocat' }).execute()
    expect(await hooks().authorize(octocat, 'team:KLN', 'join')).toBe(false)
  })

  it('refuse an owner with no role in the team, and let in an owner with a role', async () => {
    await testGrants().grant({ subject: 'octocat', role: Role.Owner })
    expect(await hooks().authorize(octocat, 'team:KLN', 'join')).toBe(false)
    await testGrants().grant(teamGrant('KLN', 'octocat', 'member'))
    expect(await hooks().authorize(octocat, 'team:KLN', 'join')).toBe(true)
  })

  describe('with the teams of the GitHub org', () => {
    const github = fakeGitHub({
      owners: ['joe'],
      teams: { 'kiln-admins': ['ana'], 'kiln-members': ['bo'], 'benchdog-admins': ['dee'] },
    })
    const withOrg = (options: Parameters<typeof roomHooks>[3] = {}) =>
      roomHooks(
        db,
        () => T0,
        orgRoles({
          org: ORG,
          kilnPrefix: 'kiln-',
          benchdogPrefix: 'benchdog-',
          apiUrl: GITHUB_API,
          token: async () => INSTALLATION_TOKEN,
          fetch: github.fetch,
        }),
        options,
      )
    const user = (id: string) => ({ id, nodeId: '' })

    it('let kiln-members, kiln-admins and an org owner join each team, with no room member row', async () => {
      for (const login of ['bo', 'ana', 'joe'])
        for (const room of ['team:KLN', 'team:OPS', 'team:ENG'])
          expect([login, room, await withOrg().authorize(user(login), room, 'join')]).toEqual([
            login,
            room,
            true,
          ])
    })

    it('refuse a login in no Kiln team, also with a Benchdog role and a room member row', async () => {
      await db.insertInto('kiln_team_members').values({ team: 'KLN', login: 'dee' }).execute()
      for (const login of ['dee', 'mallory'])
        expect([login, await withOrg().authorize(user(login), 'team:KLN', 'join')]).toEqual([
          login,
          false,
        ])
    })

    it('refuse each join and write when GitHub fails, and log the error with no token', async () => {
      const logs: string[] = []
      github.org.failing = 503
      try {
        const hooks = withOrg({ log: line => void logs.push(line) })
        expect(await hooks.authorize(user('bo'), 'team:KLN', 'join')).toBe(false)
        expect(await hooks.authorize(user('bo'), 'team:KLN', 'write')).toBe(false)
      } finally {
        github.org.failing = undefined
      }
      expect(logs[0]).toMatch(
        /^roles: GitHub GET \/orgs\/Ember-Workbench\/memberships\/bo failed: 503/,
      )
      expect(logs.join('\n')).not.toContain(INSTALLATION_TOKEN)
    })

    it('write the member and the role of the document at a join, and at the first write of this process', async () => {
      const joins: unknown[] = []
      const hooks = withOrg({ joined: async (...args) => void joins.push(args) })
      expect(await hooks.authorize(user('ana'), 'team:KLN', 'join')).toBe(true)
      expect(await hooks.authorize(user('ana'), 'team:KLN', 'write')).toBe(true)
      // bo joined through another instance: this process writes its role at its first write.
      expect(await hooks.authorize(user('bo'), 'team:KLN', 'write')).toBe(true)
      expect(await hooks.authorize(user('bo'), 'team:KLN', 'write')).toBe(true)
      expect(joins).toEqual([
        ['KLN', 'ana', [Role.Owner, Role.TeamAdmin]],
        ['KLN', 'bo', [Role.TeamMember]],
      ])
    })

    it('write no role of the document at a write when the role of GitHub did not change', async () => {
      const joins: unknown[] = []
      const hooks = withOrg({ joined: async (...args) => void joins.push(args) })
      expect(await hooks.authorize(user('ana'), 'team:KLN', 'join')).toBe(true)
      expect(await hooks.authorize(user('ana'), 'team:KLN', 'write')).toBe(true)
      expect(joins).toHaveLength(1)
      // The org moves ana from kiln-admins to kiln-members: the next write writes the role.
      github.org.teams = { ...github.org.teams, 'kiln-admins': [], 'kiln-members': ['bo', 'ana'] }
      const later = withOrg({ joined: async (...args) => void joins.push(args) })
      expect(await later.authorize(user('ana'), 'team:KLN', 'join')).toBe(true)
      joins.length = 0
      expect(await later.authorize(user('ana'), 'team:KLN', 'write')).toBe(true)
      expect(joins).toEqual([])
      github.org.teams = { ...github.org.teams, 'kiln-admins': ['ana'], 'kiln-members': ['bo'] }
    })

    it('refuse a write when the role of GitHub changed and the write of the role fails', async () => {
      let fail = false
      let roleOf = [Role.TeamMember] as string[]
      const hooks = roomHooks(
        db,
        () => T0,
        { grantsFor: async login => roleOf.map(role => ({ subject: login, role })) },
        {
          joined: async () => {
            if (fail) throw new Error('the store failed')
          },
        },
      )
      expect(await hooks.authorize(user('ana'), 'team:KLN', 'join')).toBe(true)
      roleOf = [Role.Owner, Role.TeamAdmin]
      fail = true
      expect(await hooks.authorize(user('ana'), 'team:KLN', 'write')).toBe(false)
      fail = false
      expect(await hooks.authorize(user('ana'), 'team:KLN', 'write')).toBe(true)
    })

    it('refuse the join when the write of the role of the document fails', async () => {
      const logs: string[] = []
      const hooks = withOrg({
        joined: () => Promise.reject(new Error('the store failed')),
        log: line => void logs.push(line),
      })
      expect(await hooks.authorize(user('ana'), 'team:KLN', 'join')).toBe(false)
      expect(logs).toEqual(['rooms: the join of KLN failed: the store failed'])
    })
  })

  it('refuse a user that is not a member, no user, and a room that is not a team', async () => {
    await addMembers(db, [{ team: 'OPS', login: 'octocat' }])
    expect(await hooks().authorize(octocat, 'team:KLN', 'join')).toBe(false)
    expect(await hooks().authorize(null, 'team:OPS', 'join')).toBe(false)
    for (const room of ['team:ops', 'team:', 'OPS', 'team:OPS:x', 'notifications'])
      expect(await hooks().authorize(octocat, room, 'join')).toBe(false)
  })
})

describe('the Dovetail server of the rooms', () => {
  it('runs with the Postgres stores and the Postgres bus', async () => {
    const { db, pglite } = await migratedDatabase()
    const { server } = await createRooms({
      grants: testGrants(),
      db,
      stores: pglite,
      listener: pglite,
      now: () => T0,
      log: () => {},
    })
    expect(server.bus).toBeInstanceOf(PostgresServerBus)
    server.close()
  }, 30_000)
})
