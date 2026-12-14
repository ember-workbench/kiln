// The access of the Kiln server (plan docs/plans/benchdog-iam.md, D3 and D4): the principal of a
// request, the service token in constant time, and the bootstrap of KILN_OWNERS.
import type * as Crypto from 'node:crypto'
import type { PGlite } from '@electric-sql/pglite'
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

const { createAccess, SESSION_COOKIE, tokenMatches } = await import('../src/access.ts')
const { createSession } = await import('../src/sessions.ts')
const { Role, SERVICE_ID, servicePrincipal } = await import('../src/policy.ts')
const { grantStoreOn, migratedDatabase, T0 } = await import('./support.ts')

const SERVICE_TOKEN = 'bd_service_0123456789abcdef0123456789abcdef'

const request = (headers: Record<string, string> = {}) =>
  new Request('https://kiln-api.ember-workbench.dev/benchdog/api/me', { headers })

describe('the access of the server', () => {
  let db: KilnDatabase
  let pglite: PGlite
  beforeEach(async () => {
    ;({ db, pglite } = await migratedDatabase())
  }, 30_000)

  const accessOf = (owners: string[] = [], token: string | undefined = SERVICE_TOKEN) =>
    createAccess({ db, store: grantStoreOn(pglite), owners, serviceToken: token, now: () => T0 })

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
      const access = accessOf([], undefined)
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

  describe('the bootstrap of KILN_OWNERS', () => {
    it('grants owner to each login once, with the source cli and its reason', async () => {
      const store = grantStoreOn(pglite)
      await accessOf(['joe', 'monalisa']).ready()
      await accessOf(['joe', 'monalisa']).ready()
      expect(await store.grantsFor('joe')).toEqual([
        { subject: 'joe', role: Role.Owner, effect: 'allow' },
      ])
      const audit = await store.auditLog()
      expect(audit.map(entry => [entry.after?.['subject'], entry.source, entry.reason])).toEqual([
        ['joe', 'cli', 'KILN_OWNERS bootstrap'],
        ['monalisa', 'cli', 'KILN_OWNERS bootstrap'],
      ])
    })

    it('never removes a grant: an owner that leaves KILN_OWNERS stays an owner', async () => {
      await accessOf(['joe', 'monalisa']).ready()
      const access = accessOf(['joe'])
      expect(await access.owners()).toEqual(['joe', 'monalisa'])
    })

    it('runs before the first check', async () => {
      const access = accessOf(['joe'])
      const decision = await access.authz.can(
        { id: 'joe', kind: 'user', roles: [], attributes: {} },
        'read',
        { kind: 'kiln.operate', attributes: {} },
      )
      expect(decision.allow).toBe(true)
    })

    it('gives the owners: the subjects of an owner grant with no deny grant', async () => {
      const store = grantStoreOn(pglite)
      await store.grant({ subject: 'ana', role: Role.Owner })
      await store.grant({ subject: 'bo', role: Role.Owner })
      await store.grant({ subject: 'bo', role: Role.Owner, effect: 'deny' })
      await store.grant({ subject: 'cy', role: Role.TeamAdmin, tenant: 'KLN' })
      expect(await accessOf(['joe']).owners()).toEqual(['ana', 'joe'])
    })
  })

  describe('the service principal', () => {
    it('ignores each store grant to the service principal', async () => {
      const store = grantStoreOn(pglite)
      await store.grant({ subject: SERVICE_ID, role: Role.Owner })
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
      expect(await access.owners()).toEqual([])
    })
  })
})
