// Kiln Tracker WI-13: GET /teams gives the teams of the user of the session, so the client
// knows which room `team:<KEY>` to join. A team of the server has a room member or a key of the
// ledger. The user gets each team where the GitHub org gives the login a team role (ADR "Kiln
// takes roles from GitHub org teams").
import { beforeEach, describe, expect, it } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { createApp } from '../src/app.ts'
import { orgRoles } from '../src/org-roles.ts'
import type { GrantSource } from '../src/org-roles.ts'
import { createSession } from '../src/sessions.ts'
import { fakeGitHub, GITHUB_API, INSTALLATION_TOKEN, ORG } from './github-org.ts'
import { addMembers, ENV, migratedDatabase, ORIGIN, serverDeps, T0 } from './support.ts'

describe('GET /teams', () => {
  let db: KilnDatabase

  beforeEach(async () => {
    db = (await migratedDatabase()).db
    await addMembers(db, [
      { team: 'OPS', login: 'ana' },
      { team: 'KLN', login: 'ana' },
      { team: 'HAR', login: 'bo' },
      { team: 'OPS', login: 'joe' },
      { team: 'WEB', login: 'joe' },
    ])
    // A team with a key of the ledger and no room member yet.
    await db
      .insertInto('key_teams')
      .values({ workspace: 'kiln', team: 'ENG', prefix: 'ENG', next: 1 })
      .execute()
  }, 30_000)

  const get = async (login: string | null, grants?: GrantSource) => {
    const { deps } = serverDeps(db, [], ENV)
    const headers: Record<string, string> = { origin: ORIGIN }
    if (login)
      headers.authorization = `Bearer ${(await createSession(db, { login, node_id: `U_${login}` }, T0)).session}`
    return createApp({ ...deps, ...(grants ? { grants } : {}) }).request('/teams', { headers })
  }

  it('answers 401 with no session', async () => {
    expect((await get(null)).status).toBe(401)
  })

  it('gives the teams of the user, by key, and no other team', async () => {
    const res = await get('ana')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ teams: ['KLN', 'OPS'] })
    expect(await (await get('cy')).json()).toEqual({ teams: [] })
  })

  it('gives OPS last: the app opens the first team, and OPS is the team of Benchdog (WI-18)', async () => {
    expect(await (await get('joe')).json()).toEqual({ teams: ['WEB', 'OPS'] })
  })

  it('reads the grants one time, and not when the server has no team', async () => {
    let reads = 0
    const grants = { grantsFor: async () => (reads++, []) }
    await get('ana', grants)
    expect(reads).toBe(1)
    await db.deleteFrom('kiln_team_members').execute()
    await db.deleteFrom('key_teams').execute()
    expect(await (await get('ana', grants)).json()).toEqual({ teams: [] })
    expect(reads).toBe(1)
  })

  describe('with the teams of the GitHub org', () => {
    const github = fakeGitHub({
      owners: ['joe'],
      teams: { 'kiln-admins': ['ana'], 'kiln-members': ['bo'], 'benchdog-editors': ['cy'] },
    })
    const roles = () =>
      orgRoles({
        org: ORG,
        kilnPrefix: 'kiln-',
        benchdogPrefix: 'benchdog-',
        apiUrl: GITHUB_API,
        token: async () => INSTALLATION_TOKEN,
        fetch: github.fetch,
      })
    const ALL = ['ENG', 'HAR', 'KLN', 'WEB', 'OPS']

    it('gives kiln-members, kiln-admins and an org owner each team of the server', async () => {
      for (const login of ['bo', 'ana', 'joe'])
        expect([login, await (await get(login, roles())).json()]).toEqual([login, { teams: ALL }])
    })

    it('gives a login in no Kiln team no team, also with a room member row', async () => {
      await addMembers(db, [{ team: 'KLN', login: 'cy' }])
      expect(await (await get('cy', roles())).json()).toEqual({ teams: [] })
      expect(await (await get('mallory', roles())).json()).toEqual({ teams: [] })
    })

    it('answers 503 when GitHub fails, and gives no team', async () => {
      github.org.failing = 502
      try {
        const res = await get('bo', roles())
        expect(res.status).toBe(503)
        expect(await res.json()).toEqual({
          error: 'GitHub did not give the roles, so the server refuses access',
        })
      } finally {
        github.org.failing = undefined
      }
    })
  })
})
