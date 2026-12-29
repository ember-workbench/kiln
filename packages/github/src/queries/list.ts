// The list query of Kiln: one page of the open pull requests of one list, with the fields of
// the row signals, the stack and the branches. tests/queries.test.ts checks it against the
// GitHub schema (FW-1).
// Schema: https://docs.github.com/graphql/reference/queries#search and @octokit/graphql-schema.
import type {
  MergeStateStatus,
  MergeableState,
  PullRequestState,
  ReviewDecision,
  StatusState,
  WireOf,
} from '../enums.ts'

/** The lists of WI-1, and the Inbox of the three-pane plan (DEC-4). */
export type ListKind = 'created' | 'review-requests' | 'inbox'

/**
 * The search string of a list. The search syntax of GitHub is not in the schema:
 * https://docs.github.com/search-github/searching-on-github/searching-issues-and-pull-requests
 * The part of FW-1 with a real account checks these strings.
 */
export function listSearch(kind: ListKind): string {
  const base = 'is:pr is:open archived:false'
  if (kind === 'created') return `${base} author:@me`
  // The Inbox: the pull requests of others that involve the account (an assignee, a mention, a
  // comment). https://docs.github.com/search-github/searching-on-github/searching-issues-and-pull-requests#search-by-a-user-thats-involved-in-an-issue-or-pull-request
  if (kind === 'inbox') return `${base} involves:@me -author:@me`
  return `${base} review-requested:@me`
}

/** The names, the branches, the stack and the review of a pull request: GitHub has them stored. */
const STORED_FIELDS = /* GraphQL */ `
          id
          number
          title
          body
          url
          isDraft
          state
          updatedAt
          author {
            login
          }
          repository {
            nameWithOwner
          }
          baseRefName
          baseRefOid
          headRefName
          headRefOid
          isCrossRepository
          reviewDecision
          # "You approved" in the header of a card (board Main).
          viewerLatestReview {
            state
          }
          stack {
            number
            size
            baseRefName
          }
          stackEntry {
            position
          }
`

/** The fields that GitHub computes for each pull request: the lines, the merge state, the checks. */
const COMPUTED_FIELDS = /* GraphQL */ `
          additions
          deletions
          mergeable
          mergeStateStatus
          statusCheckRollup {
            state
            contexts(first: 1) {
              checkRunCount
              checkRunCountsByState {
                state
                count
              }
              statusContextCount
              statusContextCountsByState {
                state
                count
              }
            }
          }
`

/**
 * The first rows of a list with no rows to show yet. For 50 pull requests the list query takes 5
 * to 6 seconds and this one 2 (measured on 2026-12-28), so a first visit sends both at the same
 * time. ListAnswerValue does not read its answer: `firstRowsOf` of @kiln/stacks does.
 */
export const FIRST_LIST_QUERY = /* GraphQL */ `
  query KilnFirstList($search: String!, $first: Int!) {
    rateLimit {
      cost
      remaining
      resetAt
    }
    viewer {
      login
    }
    search(query: $search, type: ISSUE, first: $first) {
      issueCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        ... on PullRequest {${STORED_FIELDS}        }
      }
    }
  }
`

export const LIST_QUERY = /* GraphQL */ `
  query KilnList(
    $search: String!
    $reviews: String!
    $inbox: String!
    $first: Int!
    $after: String
  ) {
    rateLimit {
      cost
      remaining
      resetAt
    }
    viewer {
      login
    }
    # The count of the review requests of the account: the badge of Review requests in the bar.
    # GitHub needs a first or a last value on a connection, so the count asks for one node.
    reviews: search(query: $reviews, type: ISSUE, first: 1) {
      issueCount
    }
    # The count of the Inbox: the badge of Inbox in the sidebar (DEC-4).
    inbox: search(query: $inbox, type: ISSUE, first: 1) {
      issueCount
    }
    search(query: $search, type: ISSUE, first: $first, after: $after) {
      issueCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        ... on PullRequest {${STORED_FIELDS}${COMPUTED_FIELDS}        }
      }
    }
  }
`

/** One node of the list query, as GitHub gives it. */
export interface ListNode {
  id: string
  number: number
  title: string
  /** The description, in Markdown (PullRequest.body). */
  body: string
  url: string
  isDraft: boolean
  state: WireOf<typeof PullRequestState>
  updatedAt: string
  author: { login: string } | null
  repository: { nameWithOwner: string }
  baseRefName: string
  /** The tip of the base branch: the rail foot of the stack says "main at 3e9f0c2". */
  baseRefOid: string
  headRefName: string
  headRefOid: string
  isCrossRepository: boolean
  /** The lines that the pull request adds and removes: "+188 −4" in the header of a card. */
  additions: number
  deletions: number
  reviewDecision: WireOf<typeof ReviewDecision> | null
  /** The last review of the account that reads the list (a PullRequestReviewState), or null. */
  viewerLatestReview: { state: string } | null
  mergeable: WireOf<typeof MergeableState>
  mergeStateStatus: WireOf<typeof MergeStateStatus>
  /** Undefined when GitHub sent no stack fields (FR-5). */
  stack?: { number: number; size: number; baseRefName: string } | null
  stackEntry?: { position: number } | null
  statusCheckRollup: { state: WireOf<typeof StatusState>; contexts: CheckCounts } | null
}

/**
 * The counts of the checks of a head, for "12 checks" or "1 failing". Only the fields of the
 * connection: `contexts(first: 1)`, because GitHub refuses a connection with no `first`.
 * https://docs.github.com/graphql/reference/objects#statuscheckrollupcontextconnection
 */
export interface CheckCounts {
  checkRunCount: number
  /** CheckRunState: https://docs.github.com/graphql/reference/enums#checkrunstate */
  checkRunCountsByState: { state: string; count: number }[] | null
  statusContextCount: number
  statusContextCountsByState: { state: string; count: number }[] | null
}

export interface ListData {
  viewer: { login: string }
  /** The count of the open review requests of the account (the review-requested search). */
  reviews: { issueCount: number }
  /** The count of the Inbox of the account (the involves search, DEC-4). */
  inbox: { issueCount: number }
  search: {
    issueCount: number
    pageInfo: { hasNextPage: boolean; endCursor: string | null }
    nodes: (ListNode | Record<string, never>)[]
  }
}
