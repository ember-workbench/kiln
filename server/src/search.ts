// The search of the palette across teams (Kiln Tracker WI-21, FR-22): the search endpoint of
// Scribe (`POST /scribe/search-results`, the Scribe protocol "Search") on the view
// `tracker_issue_search` of the projection. The palette asks it only for the other teams: the
// local team document has the issues of the open team.
import { CompiledQuery } from 'kysely'
import { createServer, memoryStore, postgresSearch, type Queryable } from '@scribe-ts/server'
import type { KilnDatabase } from '@kiln/db'
import { WORKSPACE } from './tracker.ts'

/** The index of the palette. The client asks for the same name. */
export const ISSUE_INDEX = 'issues'

/** The Kysely database as the queryable of Scribe: one SQL text with its parameters. */
const queryable = (db: KilnDatabase): Queryable => ({
  async query(text, params = []) {
    const { rows } = await db.executeQuery(CompiledQuery.raw(text, params))
    return { rows: rows as Record<string, unknown>[] }
  },
})

/**
 * Answers one search request of the user with the login `login` in the teams `teams`. The
 * filter of the server keeps each hit in the workspace and in these teams, whatever the query
 * asks. The search server has no commands, so its log store stays empty.
 */
export function searchIssues(db: KilnDatabase, login: string, teams: readonly string[]) {
  const provider = postgresSearch({
    pool: queryable(db),
    indexes: {
      [ISSUE_INDEX]: {
        table: 'tracker_issue_search',
        strategy: 'fts',
        schema: { searchable: ['key', 'title'], facets: ['team'], filterable: ['workspace'] },
      },
    },
  })
  const server = createServer({
    commands: [],
    store: memoryStore(),
    user: () => ({ id: login }),
    search: {
      [ISSUE_INDEX]: {
        provider,
        schema: { searchable: ['key', 'title'], facets: ['team'] },
        filter: () => ({
          and: [
            { field: 'workspace', op: 'eq', value: WORKSPACE },
            { field: 'team', op: 'in', value: [...teams] },
          ],
        }),
      },
    },
  })
  return (request: Request) => server.fetch(request)
}
