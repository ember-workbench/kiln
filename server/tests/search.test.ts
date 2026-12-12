// Kiln Tracker WI-21 (FR-22): the search of the palette across teams. POST /scribe/search-results
// is the search endpoint of Scribe on the projection. A user finds only the issues of a team that
// the user is in.
import { beforeEach, describe, expect, it } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { createApp } from '../src/app.ts'
import { createSession } from '../src/sessions.ts'
import { ENV, migratedDatabase, ORIGIN, serverDeps, T0 } from './support.ts'

const issue = (team: string, n: number, title: string) => ({
  workspace: 'kiln',
  team,
  issue: `${team}-id-${n}`,
  key: `${team}-${n}`,
  title,
  state: 'todo',
  priority: 'none',
  estimate_min: null,
  estimate_median: null,
  estimate_max: null,
  assignee: null,
  labels: JSON.stringify([]),
  parent: null,
  project: null,
  cycle: null,
  due: null,
  flag: null,
  rank: 'a0',
  created_at: new Date(T0),
  created_by: 'ana',
})

describe('POST /scribe/search-results', () => {
  let db: KilnDatabase

  beforeEach(async () => {
    db = (await migratedDatabase()).db
    await db
      .insertInto('kiln_team_members')
      .values([
        { team: 'HAR', login: 'ana' },
        { team: 'OPS', login: 'ana' },
        { team: 'WEB', login: 'bo' },
      ])
      .execute()
    await db
      .insertInto('tracker_issues')
      .values([
        issue('HAR', 63, 'The fixtures'),
        issue('OPS', 4, 'The fixtures flag is stale'),
        issue('WEB', 9, 'The fixtures of the web'),
        issue('OPS', 5, 'Remove the flag list.dense'),
      ])
      .execute()
  }, 30_000)

  const search = async (login: string | null, query: Record<string, unknown>) => {
    const { deps } = serverDeps(db, [], ENV)
    const headers: Record<string, string> = { origin: ORIGIN, 'content-type': 'application/json' }
    if (login)
      headers.authorization = `Bearer ${(await createSession(db, { login, node_id: `U_${login}` }, T0)).session}`
    return createApp(deps).request('/scribe/search-results', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        data: [{ type: 'searches', attributes: { index: 'issues', query } }],
      }),
    })
  }

  const keys = async (res: Response) => {
    const body = (await res.json()) as {
      data: { attributes: { hits: { document: { key: string } }[] } }[]
    }
    return body.data[0]!.attributes.hits.map(hit => hit.document.key).sort()
  }

  it('answers 401 with no session', async () => {
    expect((await search(null, { q: 'fixtures' })).status).toBe(401)
  })

  it('finds only the issues of the teams of the user', async () => {
    const res = await search('ana', { q: 'fixtures', typo: false })
    expect(res.status).toBe(200)
    expect(await keys(res)).toEqual(['HAR-63', 'OPS-4'])
  })

  it('keeps the limit of the teams when the query asks for another team', async () => {
    const res = await search('ana', {
      q: 'fixtures',
      typo: false,
      filter: { field: 'team', op: 'eq', value: 'WEB' },
    })
    expect(await keys(res)).toEqual([])
  })

  it('takes the filter of the palette: the other teams only', async () => {
    const res = await search('ana', {
      q: 'fixtures',
      perPage: 5,
      typo: false,
      filter: { field: 'team', op: 'neq', value: 'HAR' },
    })
    expect(await keys(res)).toEqual(['OPS-4'])
  })

  it('gives a user in no team no issue', async () => {
    expect(await keys(await search('cy', { q: 'fixtures', typo: false }))).toEqual([])
  })
})
