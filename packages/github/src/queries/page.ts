// The page query (FR-18 of the ladders and insights PRD): the text of one page of the knowledge
// base, for example a PRD page, at the head of the default branch. It costs 1 point. The report
// page of a polish round is on the branch of the pull request, so its read gives the head commit
// of the pull request as `rev` (FR-16).
// Spike FW-4 (2026-12-06, a real account): Blob.text gives a page of 265,743 bytes whole, and
// cuts a file of 519,796 bytes at 512,000 bytes with isTruncated true. So a PRD page of 420 KB
// comes back whole, and Kiln reads it with GraphQL. A cut page is not parsed.
// Schema: Repository.object(expression) ("A Git revision expression suitable for rev-parse"),
// and Blob.text and Blob.isTruncated, of @octokit/graphql-schema 16.0.0;
// https://docs.github.com/graphql/reference/objects#repository and #blob.
// The expression "HEAD:<path>" is the rev-parse form of a file at the head of the default branch:
// https://git-scm.com/docs/gitrevisions ("<rev>:<path>").
// The query has no connection, so it costs 1 point:
// https://docs.github.com/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api
import type { FileText } from './links.ts'

export function pageQuery(
  repo: string,
  path: string,
  rev = 'HEAD',
): { query: string; variables: Record<string, string> } {
  const [owner = '', name = ''] = repo.split('/')
  const query = `query KilnPage($owner: String!, $name: String!, $expression: String!) {
  rateLimit { cost remaining resetAt }
  repository(owner: $owner, name: $name) { object(expression: $expression) { ... on Blob { text isTruncated } } }
}`
  return { query, variables: { owner, name, expression: `${rev}:${path}` } }
}

type PageData = {
  repository: { object: { text?: string | null; isTruncated?: boolean } | null } | null
}

/** The text of the page, or null when the repo or the page is not there. */
export function readPage(data: PageData): FileText {
  const blob = data.repository?.object
  return typeof blob?.text === 'string'
    ? { text: blob.text, truncated: blob.isTruncated === true }
    : null
}
