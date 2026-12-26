// Loads one list (FR-5): the list query, then the restack query for the pull requests on it,
// then the groups. The caller gives the GraphQL call of one account, so the same code runs with
// DesktopHost, WebHost and FakeHost. Two queries for each refresh (NFR-6).
import {
  LIST_QUERY,
  ListAnswerValue,
  listSearch,
  readRestack,
  readValue,
  restackQuery,
  type GraphQLAnswer,
  type ListKind,
  type ListNode,
  type RateLimit,
  type Read,
  type RestackItem,
} from '@kiln/github'
import { fromListNodes } from './from-github.ts'
import { groupPullRequests, type Group } from './groups.ts'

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

export async function loadList(graphql: GraphQLCall, kind: ListKind): Promise<LoadedList> {
  const list = await graphql(LIST_QUERY, {
    search: listSearch(kind),
    reviews: listSearch('review-requests'),
    inbox: listSearch('inbox'),
    first: PAGE_SIZE,
    after: null,
  })
  const { value: data, dropped } = readValue(ListAnswerValue, list.data)
  const nodes = data.search.nodes

  const items = nodes.filter(isOpenSameRepo).map(restackItem)
  let behindBy = new Map<string, number | null>()
  let rateLimit = list.rateLimit
  if (items.length > 0) {
    const { query, variables } = restackQuery(items)
    const restack = await graphql(query, variables)
    behindBy = readRestack(items, restack.data as Parameters<typeof readRestack>[1])
    rateLimit = restack.rateLimit ?? rateLimit
  }

  const { groups, notice } = groupPullRequests(fromListNodes(nodes, behindBy))
  const unreadable = dropped.length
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
