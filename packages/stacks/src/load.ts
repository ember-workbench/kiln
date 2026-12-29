// Loads one list (FR-5): the list query, then the restack query for the pull requests on it,
// then the groups. The caller gives the GraphQL call of one account, so the same code runs with
// DesktopHost, WebHost and FakeHost. Two queries for each refresh (NFR-6), and one more for a
// first visit.
import {
  FIRST_LIST_QUERY,
  LIST_QUERY,
  ListAnswerValue,
  listSearch,
  readRestack,
  readValue,
  restackQuery,
  type GraphQLAnswer,
  type ListData,
  type ListKind,
  type ListNode,
  type RateLimit,
  type Read,
  type RestackItem,
} from '@kiln/github'
import { fromListNodes } from './from-github.ts'
import { groupPullRequests, type Group } from './groups.ts'
import type { PullRequest } from './model.ts'

export type GraphQLCall = (
  query: string,
  variables: Record<string, unknown>,
) => Promise<GraphQLAnswer<unknown>>

export interface LoadedList {
  /** The login of the account that the list is for. */
  login: string
  groups: Group[]
  /** The notice of a list with no stack data or with bad pull requests, or null. */
  notice: string | null
  /** The pull requests of the answer that Kiln cannot read, and left out (rebuild WI-6). */
  unreadable: number
  /** True when the search has more pull requests than one page. */
  more: boolean
  /** The points of the last answer. */
  rateLimit: RateLimit | null
  /** The count of the open review requests of the account. */
  reviewRequests: number
  /** The count of the Inbox of the account (DEC-4). */
  inbox: number
}

/** The pull requests of one page. 50 keeps the cost of the list query low (NFR-6). */
export const PAGE_SIZE = 50

/**
 * Loads one list. With `onFirstRows`, for a list with no rows to show yet, a fast query runs beside
 * the list query, and its rows come first: the checks, the lines and the merge state are not in
 * them. The full list replaces them. `onFirstRows` is not called after the full list.
 */
export async function loadList(
  graphql: GraphQLCall,
  kind: ListKind,
  onFirstRows?: (list: LoadedList) => void,
): Promise<LoadedList> {
  const full = graphql(LIST_QUERY, {
    search: listSearch(kind),
    reviews: listSearch('review-requests'),
    inbox: listSearch('inbox'),
    first: PAGE_SIZE,
    after: null,
  })
  let done = false
  // The restack need of the first rows: the full list has the same rows as a rule.
  let early: EarlyRestack = null
  if (onFirstRows !== undefined)
    void readFirstRows(graphql, kind).then(
      ({ list, items }) => {
        if (done) return
        onFirstRows(list)
        if (items.length === 0) return
        const { query, variables } = restackQuery(items)
        const answer = graphql(query, variables)
        // The list below waits for this answer. If the full list fails, no one does.
        answer.catch(() => undefined)
        early = { key: JSON.stringify(variables), answer }
      },
      // The full list has all that the first rows have, and it tells the errors of GitHub.
      () => undefined,
    )

  const answer = await full.finally(() => (done = true))
  const { value: data, dropped } = readValue(ListAnswerValue, answer.data)
  const items = data.search.nodes.filter(isOpenSameRepo).map(restackItem)
  let behindBy = new Map<string, number | null>()
  let rateLimit = answer.rateLimit
  if (items.length > 0) {
    const { query, variables } = restackQuery(items)
    const same = earlyAnswer(early, JSON.stringify(variables))
    const restack = await (same ?? graphql(query, variables))
    behindBy = readRestack(items, restack.data as Parameters<typeof readRestack>[1])
    rateLimit = restack.rateLimit ?? rateLimit
  }
  return listOf(data, fromListNodes(data.search.nodes, behindBy), dropped.length, rateLimit)
}

type EarlyRestack = { key: string; answer: Promise<GraphQLAnswer<unknown>> } | null

/** The restack answer of the first rows when the full list asks the same question. */
const earlyAnswer = (early: EarlyRestack, key: string) =>
  early?.key === key ? early.answer : undefined

/** The fields that the first list query does not ask for, as an answer that has no data in them. */
const NOT_READ = {
  additions: 0,
  deletions: 0,
  mergeable: 'UNKNOWN',
  mergeStateStatus: 'UNKNOWN',
  statusCheckRollup: null,
}

/** The first rows: they read through the same strict value as the full list. */
async function readFirstRows(
  graphql: GraphQLCall,
  kind: ListKind,
): Promise<{ list: LoadedList; items: RestackItem[] }> {
  const answer = await graphql(FIRST_LIST_QUERY, { search: listSearch(kind), first: PAGE_SIZE })
  const { viewer, search } = answer.data as Pick<ListData, 'viewer' | 'search'>
  const nodes = search.nodes.map(node => ('id' in node ? { ...node, ...NOT_READ } : node))
  const { value: data, dropped } = readValue(ListAnswerValue, {
    viewer,
    reviews: { issueCount: 0 },
    inbox: { issueCount: 0 },
    search: { ...search, nodes },
  })
  const prs = fromListNodes(data.search.nodes, new Map()).map(pr => ({ ...pr, partial: true }))
  return {
    list: listOf(data, prs, dropped.length, answer.rateLimit),
    items: data.search.nodes.filter(isOpenSameRepo).map(restackItem),
  }
}

function listOf(
  data: Read<ListData>,
  prs: PullRequest[],
  unreadable: number,
  rateLimit: RateLimit | null,
): LoadedList {
  const { groups, notice } = groupPullRequests(prs)
  const notices = [notice, unreadableNotice(unreadable)].filter(text => text !== null)
  return {
    login: data.viewer.login,
    groups,
    notice: notices.length > 0 ? notices.join(' ') : null,
    unreadable,
    more: data.search.pageInfo.hasNextPage,
    rateLimit,
    reviewRequests: data.reviews.issueCount,
    inbox: data.inbox.issueCount,
  }
}

/** The notice of the pull requests that Kiln cannot read, or null (FR-8). */
export function unreadableNotice(count: number): string | null {
  if (count === 0) return null
  return `Kiln could not read ${count} pull ${count === 1 ? 'request' : 'requests'} of this list.`
}

/** The head of a fork is in another repo, so the compare of its base repo cannot find it. */
function isOpenSameRepo(node: ListNodeLike): node is Read<ListNode> {
  return 'id' in node && node.state === 'OPEN' && !node.isCrossRepository
}

type ListNodeLike = Read<ListNode> | Read<Record<string, never>>

function restackItem(node: Read<ListNode>): RestackItem {
  const [owner = '', repo = ''] = node.repository.nameWithOwner.split('/')
  return { key: node.id, owner, repo, base: node.baseRefName, head: node.headRefName }
}
