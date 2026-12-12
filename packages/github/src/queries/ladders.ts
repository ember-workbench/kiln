// The ladders query (FR-13 of the ladders and insights PRD, DEC-10): for each pull request of a
// stack, the text of tree.json at its head commit. The ladder of a branch is only in tree.json of
// that branch, so Kiln reads it there. Each name is a variable, as in the restack query.
// tests/queries.test.ts checks the query against the GitHub schema (FW-1).
// Schema: Repository.object(expression) ("A Git revision expression suitable for rev-parse"),
// and Blob.text and Blob.isTruncated, of @octokit/graphql-schema 16.0.0;
// https://docs.github.com/graphql/reference/objects#repository and #blob.
// The expression "<oid>:<path>" is the rev-parse form of a file at a commit:
// https://git-scm.com/docs/gitrevisions ("<rev>:<path>").
// The query has no connection, so it costs 1 point:
// https://docs.github.com/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api
import type { FileText } from './links.ts'

export interface LadderItem {
  /** The key of the answer, for example the node id of the pull request. */
  key: string
  owner: string
  repo: string
  /** The head commit of the pull request (headRefOid). */
  oid: string
  /** The folder of the knowledge base, for example docs. */
  folder: string
}

export function laddersQuery(items: LadderItem[]): {
  query: string
  variables: Record<string, string>
} {
  const params: string[] = []
  const fields: string[] = []
  const variables: Record<string, string> = {}
  items.forEach((item, i) => {
    params.push(`$o${i}: String!, $n${i}: String!, $e${i}: String!`)
    fields.push(
      `p${i}: repository(owner: $o${i}, name: $n${i}) { tree: object(expression: $e${i}) { ... on Blob { text isTruncated } } }`,
    )
    variables[`o${i}`] = item.owner
    variables[`n${i}`] = item.repo
    variables[`e${i}`] = `${item.oid}:${item.folder}/tree.json`
  })
  const signature = params.length === 0 ? '' : `(${params.join(', ')})`
  const query = `query KilnLadders${signature} {\n  rateLimit { cost remaining resetAt }\n  ${fields.join('\n  ')}\n}`
  return { query, variables }
}

type Blob = { text?: string | null; isTruncated?: boolean } | null
type LaddersData = Record<string, { tree: Blob } | null>

/** The text of tree.json at each head, by key. Null with no file or no repo. */
export function readLadders(items: LadderItem[], data: LaddersData): Map<string, FileText> {
  return new Map(
    items.map((item, i) => {
      const blob = data[`p${i}`]?.tree
      return [
        item.key,
        typeof blob?.text === 'string'
          ? { text: blob.text, truncated: blob.isTruncated === true }
          : null,
      ]
    }),
  )
}
