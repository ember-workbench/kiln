// The insight states query (FR-23 of the ladders and insights PRD): the live state of each insight
// pull request that links.json records as open. A live merged or closed state wins over the
// record. Each name and number is a variable, as in the restack query.
// tests/queries.test.ts checks the query against the GitHub schema (FW-1).
// Schema: Repository.pullRequest(number) and PullRequest.state (OPEN, CLOSED, MERGED) of
// @octokit/graphql-schema 16.0.0; https://docs.github.com/graphql/reference/objects#pullrequest.
// The query has no connection, so it costs 1 point:
// https://docs.github.com/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api

/** The live state of a pull request: OPEN, CLOSED or MERGED. */
export type PrState = 'OPEN' | 'CLOSED' | 'MERGED'

export function insightStatesQuery(
  repo: string,
  numbers: readonly number[],
): { query: string; variables: Record<string, string | number> } {
  const [owner = '', name = ''] = repo.split('/')
  const variables: Record<string, string | number> = { owner, name }
  const params = ['$owner: String!', '$name: String!']
  const fields = numbers.map((number, i) => {
    params.push(`$p${i}: Int!`)
    variables[`p${i}`] = number
    return `p${i}: pullRequest(number: $p${i}) { state }`
  })
  const query = `query KilnInsightStates(${params.join(', ')}) {\n  rateLimit { cost remaining resetAt }\n  repository(owner: $owner, name: $name) { ${fields.join(' ')} }\n}`
  return { query, variables }
}

type StatesData = { repository: Record<string, { state?: string } | null> | null }

/** The live state of each pull request, by number. A pull request that GitHub did not give is not in the map. */
export function readInsightStates(
  numbers: readonly number[],
  data: StatesData,
): Map<number, PrState> {
  const states = new Map<number, PrState>()
  numbers.forEach((number, i) => {
    const state = data.repository?.[`p${i}`]?.state
    if (state === 'OPEN' || state === 'CLOSED' || state === 'MERGED') states.set(number, state)
  })
  return states
}
