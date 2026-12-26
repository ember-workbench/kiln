// The team livery of the White label screen (three-pane plan TP-8, TP-9): GET /team/livery for the
// members of the team, PUT /team/livery for the owners and the admins of the team.
import { beforeEach, describe, expect, it } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { createApp } from '../src/app.ts'
import { createSession } from '../src/sessions.ts'
import { Role } from '../src/policy.ts'
import { addMembers, ENV, migratedDatabase, ORIGIN, serverDeps, T0, testGrants } from './support.ts'

const ACME = { name: 'Acme Review', accent: '#2F5BD3', accentDark: '#8fb0ff', paper: '#f2f4f8' }

describe('/team/livery', () => {
  let db: KilnDatabase

  beforeEach(async () => {
    db = (await migratedDatabase()).db
    // The grants of Benchdog Authz are the roles (ADR 0009): addMembers writes the row and the grant.
    await addMembers(db, [
      { team: 'HAR', login: 'ana', role: 'admin' },
      { team: 'HAR', login: 'bo', role: 'member' },
      { team: 'OPS', login: 'ana', role: 'member' },
    ])
  }, 30_000)

  const call = async (
    method: 'GET' | 'PUT',
    login: string | null,
    body?: unknown,
    path = '/team/livery',
  ) => {
    const { deps } = serverDeps(db, [], ENV)
    const headers: Record<string, string> = { origin: ORIGIN, 'content-type': 'application/json' }
    if (login)
      headers.authorization = `Bearer ${(await createSession(db, { login, node_id: `U_${login}` }, T0)).session}`
    return createApp(deps).request(path, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  }

  it('answers 401 with no session', async () => {
    expect((await call('GET', null)).status).toBe(401)
    expect((await call('PUT', null, ACME)).status).toBe(401)
  })

  it('answers 404 when the team has no livery', async () => {
    const res = await call('GET', 'bo')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'The team has no livery' })
  })

  it('answers 403 to a user with no team', async () => {
    expect((await call('GET', 'cy')).status).toBe(403)
  })

  it('keeps the livery of an admin, with the dark accent and Built on Kiln', async () => {
    const put = await call('PUT', 'ana', { ...ACME, builtOnKiln: false })
    expect(put.status).toBe(200)
    const saved = { ...ACME, accent: '#2f5bd3', builtOnKiln: false }
    expect(await put.json()).toEqual(saved)
    // A member of the team reads it, and a second save replaces it.
    expect(await (await call('GET', 'bo')).json()).toEqual(saved)
    await call('PUT', 'ana', { name: 'Acme', accent: '#2f5bd3', paper: '#f2f4f8' })
    expect(await (await call('GET', 'bo')).json()).toEqual({
      name: 'Acme',
      accent: '#2f5bd3',
      paper: '#f2f4f8',
      builtOnKiln: true,
    })
  })

  // A logo is 100 KB or less, so a body over 150 KB is not a livery.
  it('answers 413 for a body over 150 KB, and keeps nothing', async () => {
    const response = await call('PUT', 'ana', {
      ...ACME,
      logo: `<svg>${'a'.repeat(160_000)}</svg>`,
    })
    expect(response.status).toBe(413)
    expect((await call('GET', 'ana')).status).toBe(404)
  })

  it('checks the guard before the body limit: a member who is not an admin gets 403, not 413', async () => {
    const response = await call('PUT', 'bo', { ...ACME, logo: `<svg>${'a'.repeat(160_000)}</svg>` })
    expect(response.status).toBe(403)
  })

  it('answers 403 to a member who is not an admin', async () => {
    const res = await call('PUT', 'bo', ACME)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Owners and admins of the team only' })
  })

  it('lets a guest read the livery of its team, and not change it (FR-29)', async () => {
    await addMembers(db, [{ team: 'HAR', login: 'gil', role: 'guest' }])
    await call('PUT', 'ana', ACME)
    expect((await call('GET', 'gil')).status).toBe(200)
    expect((await call('PUT', 'gil', ACME)).status).toBe(403)
  })

  it('fails closed: a row of kiln_team_members with no grant reads nothing (ADR 0009)', async () => {
    await db
      .insertInto('kiln_team_members')
      .values({ team: 'HAR', login: 'dee', role: 'member' })
      .execute()
    const res = await call('GET', 'dee')
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'You are not in this team' })
  })

  it('takes the first team where the user has a role, as GET /teams does', async () => {
    // `dee` left ACE: the row of the room stays, and the org gives no role there. `eve` has a role
    // in each team, and joined no room.
    await db.insertInto('kiln_team_members').values({ team: 'ACE', login: 'dee' }).execute()
    await addMembers(db, [{ team: 'HAR', login: 'dee', role: 'guest' }])
    await testGrants().grant({ subject: 'eve', role: Role.TeamMember })
    await call('PUT', 'ana', ACME)
    expect((await call('GET', 'dee')).status).toBe(200)
    await db.deleteFrom('kiln_team_members').where('team', '=', 'ACE').execute()
    expect((await call('GET', 'eve')).status).toBe(200)
  })

  it('answers 422 for a bad value, and keeps no part of it', async () => {
    for (const bad of [
      { ...ACME, accent: 'blue' },
      { ...ACME, name: '' },
      { ...ACME, paper: undefined },
      { ...ACME, logo: '<html></html>' },
      { ...ACME, builtOnKiln: 'yes' },
      'Acme',
    ]) {
      const res = await call('PUT', 'ana', bad)
      expect(res.status).toBe(422)
    }
    expect((await call('GET', 'ana')).status).toBe(404)
  })

  it('keeps a safe copy of an SVG logo', async () => {
    const logo = '<svg viewBox="0 0 4 4" onload="alert(1)"><rect width="4" height="4"/></svg>'
    const res = await call('PUT', 'ana', { ...ACME, logo })
    expect(res.status).toBe(200)
    expect((await res.json()).logo).toBe(
      '<svg viewBox="0 0 4 4"><rect width="4" height="4"/></svg>',
    )
  })

  it('reads the livery of the team in ?team', async () => {
    await call('PUT', 'ana', ACME, '/team/livery?team=OPS').then(res =>
      expect(res.status).toBe(403),
    )
    await call('PUT', 'ana', ACME, '/team/livery?team=HAR')
    expect((await call('GET', 'ana', undefined, '/team/livery?team=OPS')).status).toBe(404)
    expect((await call('GET', 'ana', undefined, '/team/livery?team=HAR')).status).toBe(200)
  })
})
