// Kiln Tracker WI-13: GET /teams gives the teams of the user of the session, so the client
// knows which room `team:<KEY>` to join.
import { beforeEach, describe, expect, it } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { createApp } from '../src/app.ts'
import { createSession } from '../src/sessions.ts'
import { ENV, migratedDatabase, ORIGIN, serverDeps, T0 } from './support.ts'

describe('GET /teams', () => {
  let db: KilnDatabase

  beforeEach(async () => {
    db = (await migratedDatabase()).db
    await db
      .insertInto('kiln_team_members')
      .values([
        { team: 'OPS', login: 'ana' },
        { team: 'KLN', login: 'ana' },
        { team: 'HAR', login: 'bo' },
        { team: 'OPS', login: 'joe' },
        { team: 'WEB', login: 'joe' },
      ])
      .execute()
  }, 30_000)

  const get = async (login: string | null) => {
    const { deps } = serverDeps(db, [], ENV)
    const headers: Record<string, string> = { origin: ORIGIN }
    if (login)
      headers.authorization = `Bearer ${(await createSession(db, { login, node_id: `U_${login}` }, T0)).session}`
    return createApp(deps).request('/teams', { headers })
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
})
