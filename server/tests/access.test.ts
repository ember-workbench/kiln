// The access of the Kiln server (plan docs/plans/benchdog-iam.md, D3 and D4): the principal of a
// request, the service token in constant time, and the roles from the teams of the GitHub org
// (ADR "Kiln takes roles from GitHub org teams").
import type * as Crypto from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KilnDatabase } from '@kiln/db'

const compares = vi.hoisted(() => ({ count: 0 }))
vi.mock('node:crypto', async importOriginal => {
  const crypto = await importOriginal<typeof Crypto>()
  return {
    ...crypto,
    timingSafeEqual: (a: NodeJS.ArrayBufferView, b: NodeJS.ArrayBufferView) => {
      compares.count += 1
      return crypto.timingSafeEqual(a, b)
    },
  }
})

const { createAccess, githubManagedStore, SESSION_COOKIE, tokenMatches } =
  await import('../src/access.ts')
const { orgRoles } = await import('../src/org-roles.ts')
const { GitHubOrgError } = await import('@benchdog-ts/authz')
const { createSession } = await import('../src/sessions.ts')
const { Role, SERVICE_ID, servicePrincipal, userPrincipal } = await import('../src/policy.ts')
const { migratedDatabase, T0 } = await import('./support.ts')
const { fakeGitHub, GITHUB_API, INSTALLATION_TOKEN, ORG } = await import('./github-org.ts')

const SERVICE_TOKEN = 'bd_service_0123456789abcdef0123456789abcdef'

const request = (headers: Record<string, string> = {}) =>
  new Request('https://kiln-api.ember-workbench.dev/benchdog/api/me', { headers })

describe('the access of the server', () => {
  let db: KilnDatabase
  beforeEach(async () => {
    ;({ db } = await migratedDatabase())
  }, 30_000)

  const TEAMS = { 'kiln-admins': ['ana'], 'kiln-members': ['bo'], 'benchdog-editors': ['cy'] }
  const github = fakeGitHub({ owners: ['joe'], teams: TEAMS })
  const roles = () =>
    orgRoles({
      org: ORG,
      kilnPrefix: 'kiln-',
      benchdogPrefix: 'benchdog-',
      apiUrl: GITHUB_API,
      token: async () => INSTALLATION_TOKEN,
      fetch: github.fetch,
    })
  const accessOf = () =>
    createAccess({ db, grants: roles(), serviceToken: SERVICE_TOKEN, now: () => T0, log: () => {} })
  const can = async (login: string, permission: string, tenant?: string) => {
    const dot = permission.lastIndexOf('.')
    const decision = await accessOf().authz.can(userPrincipal(login), permission.slice(dot + 1), {
      kind: permission.slice(0, dot),
      ...(tenant === undefined ? {} : { tenant }),
      attributes: {},
    })
    return decision.allow
  }

  describe('principalOf', () => {
    it('reads the Kiln session of the bearer header', async () => {
      const { session } = await createSession(db, { login: 'ana', node_id: 'U_1' }, T0)
      const principal = await accessOf().principalOf(
        request({ authorization: `Bearer ${session}` }),
      )
      expect(principal).toMatchObject({ id: 'ana', kind: 'user', roles: [] })
    })

    it('reads the session cookie of the dashboard only when the route allows cookies', async () => {
      const { session } = await createSession(db, { login: 'ana', node_id: 'U_1' }, T0)
      const cookie = { cookie: `other=1; ${SESSION_COOKIE}=${session}` }
      expect(await accessOf().principalOf(request(cookie), { cookie: true })).toMatchObject({
        id: 'ana',
        kind: 'user',
      })
      expect(await accessOf().principalOf(request(cookie))).toBeNull()
    })

    it('reads the service token as the service principal, in constant time', async () => {
      compares.count = 0
      const principal = await accessOf().principalOf(
        request({ authorization: `Bearer ${SERVICE_TOKEN}` }),
      )
      expect(principal).toEqual({
        id: SERVICE_ID,
        kind: 'service',
        roles: [Role.Service],
        attributes: {},
      })
      expect(compares.count).toBeGreaterThan(0)
    })

    it('gives null for a bad token, an ended session and no header', async () => {
      const access = accessOf()
      expect(await access.principalOf(request({ authorization: 'Bearer s_nothing' }))).toBeNull()
      expect(
        await access.principalOf(request({ authorization: `Bearer ${SERVICE_TOKEN}x` })),
      ).toBeNull()
      expect(await access.principalOf(request({ authorization: 'Basic abc' }))).toBeNull()
      expect(await access.principalOf(request())).toBeNull()
      const { session } = await createSession(
        db,
        { login: 'ana', node_id: 'U_1' },
        T0 - 2 * 86_400_000,
      )
      expect(await access.principalOf(request({ authorization: `Bearer ${session}` }))).toBeNull()
    })

    it('reads no service token when the server has none', async () => {
      const access = createAccess({
        db,
        grants: roles(),
        serviceToken: undefined,
        now: () => T0,
        log: () => {},
      })
      expect(await access.principalOf(request({ authorization: 'Bearer ' }))).toBeNull()
      expect(await access.principalOf(request({ authorization: 'Bearer undefined' }))).toBeNull()
    })
  })

  describe('tokenMatches', () => {
    it('compares with timingSafeEqual, also for tokens of a different length', () => {
      compares.count = 0
      expect(tokenMatches('abc', 'abc')).toBe(true)
      expect(tokenMatches('abd', 'abc')).toBe(false)
      expect(tokenMatches('abcd', 'abc')).toBe(false)
      expect(tokenMatches('', 'abc')).toBe(false)
      expect(compares.count).toBe(4)
    })
  })

  describe('the roles from the teams of the GitHub org', () => {
    it('lets kiln-admins and an org owner do each Kiln permission, in each team', async () => {
      for (const login of ['ana', 'joe']) {
        expect([login, await can(login, 'kiln.operate.read')]).toEqual([login, true])
        expect([login, await can(login, 'kiln.member.write', 'KLN')]).toEqual([login, true])
      }
    })

    it('lets kiln-members do the permissions of team-member in each team, and no more', async () => {
      for (const team of ['KLN', 'ENG', 'OPS']) {
        expect([team, await can('bo', 'kiln.cycle.read', team)]).toEqual([team, true])
        expect([team, await can('bo', 'kiln.linear.edit', team)]).toEqual([team, true])
        expect([team, await can('bo', 'kiln.member.write', team)]).toEqual([team, false])
      }
      expect(await can('bo', 'kiln.operate.read')).toBe(false)
      expect(await can('bo', 'flag.read', 'production')).toBe(false)
    })

    it('gives a login in no Kiln team no Kiln permission', async () => {
      expect(await can('mallory', 'kiln.cycle.read', 'KLN')).toBe(false)
      expect(await can('cy', 'kiln.cycle.read', 'KLN')).toBe(false)
      expect(await can('cy', 'flag.write', 'production')).toBe(true)
    })

    it('tells the owners: kiln-admins and the org owners', async () => {
      const access = accessOf()
      expect(access.knownOwner('ana')).toBe(false)
      expect(
        await Promise.all(['ana', 'joe', 'bo', 'mallory'].map(login => access.isOwner(login))),
      ).toEqual([true, true, false, false])
      expect(['ana', 'joe', 'bo', 'mallory'].map(login => access.knownOwner(login))).toEqual([
        true,
        true,
        false,
        false,
      ])
    })

    it('tells no owner for a grant in one tenant, or with a deny grant', async () => {
      const access = createAccess({
        db,
        grants: {
          grantsFor: async subject =>
            subject === 'ana'
              ? [{ subject, role: Role.Owner, tenant: 'KLN' }]
              : [
                  { subject, role: Role.Owner },
                  { subject, role: Role.Owner, effect: 'deny' },
                ],
        },
        serviceToken: undefined,
        now: () => T0,
        log: () => {},
      })
      expect([await access.isOwner('ana'), await access.isOwner('bo')]).toEqual([false, false])
    })

    it('logs the cause of a store that fails, and not the SQL with the login', async () => {
      const lines: string[] = []
      // The error of Drizzle has the SQL, and the error of Postgres is its cause.
      const failure = new Error('Failed query: select … params: ana', {
        cause: new Error('the store did not answer'),
      })
      const access = createAccess({
        db,
        grants: { grantsFor: () => Promise.reject(failure) },
        serviceToken: undefined,
        now: () => T0,
        log: line => void lines.push(line),
      })
      await expect(access.isOwner('ana')).rejects.toThrow(failure)
      expect(lines).toEqual(['roles: the store did not answer'])
    })

    it('forgets an owner after the cache period, and at once when the lookup fails', async () => {
      let now = T0
      let fail = false
      const access = createAccess({
        db,
        grants: {
          grantsFor: async login => {
            if (fail) throw new GitHubOrgError('GitHub GET /orgs/x failed: 502')
            return [{ subject: login, role: Role.Owner }]
          },
        },
        serviceToken: undefined,
        now: () => now,
        log: () => {},
      })
      await access.isOwner('ana')
      now += 5 * 60_000 - 1
      expect(access.knownOwner('ana')).toBe(true)
      now += 1
      expect(access.knownOwner('ana')).toBe(false)
      await access.isOwner('ana')
      fail = true
      await expect(access.isOwner('ana')).rejects.toBeInstanceOf(GitHubOrgError)
      expect(access.knownOwner('ana')).toBe(false)
    })

    it('writes no grant: a grant or a revoke refuses with the name of the org', async () => {
      const store = githubManagedStore(roles(), ORG)
      const refused =
        'Access is managed in the GitHub org Ember-Workbench: add the person to a team'
      await expect(store.grant({ subject: 'mallory', role: Role.Owner })).rejects.toThrow(refused)
      await expect(store.revoke({ subject: 'ana', role: Role.Owner })).rejects.toThrow(refused)
      await expect(store.putRole('owner', { permissions: ['*'] })).rejects.toThrow(refused)
      await expect(store.deleteRole('owner')).rejects.toThrow(refused)
      expect(await store.grantsFor('ana')).toEqual([
        { subject: 'ana', role: Role.Owner },
        { subject: 'ana', role: Role.TeamAdmin },
      ])
      expect([await store.list(), await store.roles(), await store.auditLog()]).toEqual([
        [],
        {},
        [],
      ])
    })
  })

  describe('the service principal', () => {
    it('gets its role from the token only, with no GitHub call, and no authz permission', async () => {
      github.calls.length = 0
      const access = accessOf()
      for (const [kind, action] of [
        ['authz.grant', 'write'],
        ['kiln.operate', 'read'],
      ] as const)
        expect([
          kind,
          (await access.authz.can(servicePrincipal(), action, { kind, attributes: {} })).allow,
        ]).toEqual([kind, false])
      expect(
        (await access.authz.can(servicePrincipal(), 'write', { kind: 'flag', attributes: {} }))
          .allow,
      ).toBe(true)
      expect(github.calls).toEqual([])
      expect(access.knownOwner(SERVICE_ID)).toBe(false)
    })
  })
})
