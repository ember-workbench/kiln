// GET /service/roles/:login?app=<app> (ADR 0015): another service asks for the roles of a person
// in its own app. The answer has the effective roles behind the GitHub org, not the stored grants.
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import type { AuthzStore } from '@benchdog-ts/authz'
import type { KilnDatabase } from '@kiln/db'
import { createApp } from '../src/app.ts'
import { orgRoles, rolesSource } from '../src/org-roles.ts'
import { Role } from '../src/policy.ts'
import { createSession } from '../src/sessions.ts'
import { fakeGitHub, GITHUB_API, INSTALLATION_TOKEN, ORG } from './github-org.ts'
import { ENV, grantStoreOn, migratedDatabase, serverDeps, T0 } from './support.ts'

const PUBLIC = 'https://kiln-api.ember-workbench.dev'
const NOTES = 'notes-secret-0123456789abcdef0123456789'
const WIKI = 'wiki-secret-0123456789abcdef01234567890'
const YARD = 'yard-secret-0123456789abcdef01234567890'
const SERVICE_TOKEN = 'bd_service_0123456789abcdef0123456789abcdef'

describe('GET /service/roles/:login', () => {
  let db: KilnDatabase
  let pglite: PGlite
  let store: AuthzStore
  beforeEach(async () => {
    ;({ db, pglite } = await migratedDatabase())
    store = grantStoreOn(pglite)
  }, 30_000)

  function server() {
    const github = fakeGitHub({ owners: ['Joe'], members: ['OctoCat', 'dee'], pending: ['pat'] })
    const org = orgRoles({
      org: ORG,
      kilnPrefix: 'kiln-',
      benchdogPrefix: 'benchdog-',
      apiUrl: GITHUB_API,
      token: async () => INSTALLATION_TOKEN,
      fetch: github.fetch,
      now: () => T0,
    })
    const { deps, logs } = serverDeps(db, [], {
      ...ENV,
      KILN_PUBLIC_URL: PUBLIC,
      KILN_ROLES: 'benchdog',
      KILN_BENCHDOG_TOKEN: SERVICE_TOKEN,
      KILN_ROLE_APPS: 'notes, wiki,quiet',
      KILN_ROLE_APP_SECRETS: `notes=${NOTES}, wiki=${WIKI},lumberyard=${YARD}`,
    })
    const grants = rolesSource('benchdog', org, store)
    const app = createApp({ ...deps, grants, accessStore: { store, org } })
    const get = (path: string, bearer?: string) =>
      app.fetch(
        new Request(`${PUBLIC}${path}`, {
          headers: bearer === undefined ? {} : { authorization: `Bearer ${bearer}` },
        }),
      )
    const roles = async (login: string, app = 'notes', secret = NOTES) => {
      const res = await get(`/service/roles/${encodeURIComponent(login)}?app=${app}`, secret)
      expect([login, res.status]).toEqual([login, 200])
      return ((await res.json()) as { roles: string[] }).roles
    }
    return { get, roles, github, logs }
  }

  it('answers the full role names of the app, for each case of the login', async () => {
    const { get, roles } = server()
    await store.grant({ subject: 'octocat', role: 'notes-editor' })
    const res = await get('/service/roles/OctoCat?app=notes', NOTES)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({ login: 'OctoCat', app: 'notes', roles: ['notes-editor'] })
    expect(await roles('octocat')).toEqual(['notes-editor'])
    await store.grant({ subject: 'octocat', role: 'notes-member' })
    expect(await roles('octocat')).toEqual(['notes-editor', 'notes-member'])
  })

  it('serves Lumberyard, whose roles are in the policy of the code', async () => {
    const { roles } = server()
    await store.grant({ subject: 'dee', role: Role.LumberyardMember })
    expect(await roles('dee', 'lumberyard', YARD)).toEqual(['lumberyard-member'])
  })

  it('names no role of Kiln, of Benchdog or of another app', async () => {
    const { roles } = server()
    for (const role of [Role.Admin, Role.TeamAdmin, 'wiki-owner', Role.LumberyardOwner])
      await store.grant({ subject: 'dee', role })
    expect(await roles('dee')).toEqual([])
    expect(await roles('dee', 'wiki', WIKI)).toEqual(['wiki-owner'])
  })

  it('answers an empty list for a login with no role, and never a 404', async () => {
    const { roles, github } = server()
    for (const login of ['dee', 'mallory', 'kiln:server', 'dependabot[bot]', 'a/../b', 'a b'])
      expect([login, await roles(login)]).toEqual([login, []])
    // GitHub gets no name that is not a login.
    const asked = ['dee', 'mallory'].map(login => `/orgs/${ORG}/memberships/${login}`)
    expect(github.calls.map(call => call.path)).toEqual(asked)
  })

  it('reads the roles behind the org: a stored grant of a person who left gives nothing', async () => {
    const { roles, github } = server()
    for (const subject of ['mallory', 'pat', 'dee'])
      await store.grant({ subject, role: 'notes-owner' })
    expect([await roles('mallory'), await roles('pat')]).toEqual([[], []])
    github.org.members = []
    expect(await roles('dee')).toEqual([])
  })

  it('applies a deny grant', async () => {
    const { roles } = server()
    await store.grant({ subject: 'dee', role: 'notes-editor' })
    await store.grant({ subject: 'dee', role: 'notes-editor', effect: 'deny' })
    expect(await roles('dee')).toEqual([])
  })

  it('gives an owner of Kiln the owner role of the app: a deny takes it from a member only', async () => {
    const { roles } = server()
    // An org owner has no stored grant that counts, so this is the only way into the app.
    expect(await roles('Joe')).toEqual(['notes-owner'])
    await store.grant({ subject: 'dee', role: Role.Owner })
    expect(await roles('dee')).toEqual(['notes-owner'])
    expect(await roles('dee', 'wiki', WIKI)).toEqual(['wiki-owner'])
    await store.grant({ subject: 'dee', role: 'notes-owner', effect: 'deny' })
    expect(await roles('dee')).toEqual([])
    // The server ignores each stored grant of an org owner, also a deny.
    await store.grant({ subject: 'joe', role: 'notes-owner', effect: 'deny' })
    expect(await roles('Joe')).toEqual(['notes-owner'])
  })

  it('lets an app read only its own roles', async () => {
    const { get } = server()
    for (const app of ['wiki', 'lumberyard', 'quiet', 'kiln', 'nothing', ''])
      expect([app, (await get(`/service/roles/Joe?app=${app}`, NOTES)).status]).toEqual([app, 403])
    expect((await get('/service/roles/Joe', NOTES)).status).toBe(403)
    // Two apps in the query: Kiln takes no guess.
    expect((await get('/service/roles/Joe?app=notes&app=wiki', NOTES)).status).toBe(403)
  })

  it('refuses each caller with no secret of an app, also an owner and the service token', async () => {
    const { get } = server()
    const { session } = await createSession(db, { login: 'Joe', node_id: 'U_Joe' }, T0)
    for (const bearer of [undefined, 'notes', `${NOTES}x`, session, SERVICE_TOKEN, 'undefined'])
      for (const app of ['notes', 'quiet'])
        expect((await get(`/service/roles/Joe?app=${app}`, bearer)).status).toBe(401)
  })

  it('gives a secret of an app no other route', async () => {
    const { get } = server()
    for (const path of ['/operate', '/teams', '/export', '/benchdog/api/me'])
      expect([path, (await get(path, NOTES)).status]).toEqual([path, 401])
  })

  it('answers 503 when GitHub does not answer, and logs no secret', async () => {
    const { get, github, logs } = server()
    github.org.failing = 503
    expect((await get('/service/roles/Joe?app=notes', NOTES)).status).toBe(503)
    expect(logs.join('\n')).not.toContain(NOTES)
  })
})
