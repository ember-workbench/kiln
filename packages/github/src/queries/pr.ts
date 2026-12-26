// The query of the PR frame (FR-9 to FR-12): one query for one pull request, with the header,
// the stack, the timeline, the commits, the checks, the threads and the files (NFR-6). The
// patches come from REST (rest.ts), because GraphQL gives no patch. tests/queries.test.ts checks
// the query against the GitHub schema (FW-1).
// Schema: @octokit/graphql-schema 16.0.0; https://docs.github.com/graphql/reference/objects#pullrequest
// The cost: about 210 requests of nodes (100 checks with 50 annotations, 100 threads with 20
// comments), so 2 or 3 points. FW-1 measures it with a real account.
import type {
  CheckAnnotationLevel,
  CheckConclusion,
  CheckStatus,
  ReviewState,
  StatusState,
  WireOf,
} from '../enums.ts'
import type { CheckCounts, ListNode } from './list.ts'

/** The types of the timeline of FR-10, in the order of PullRequestTimelineItemsItemType. */
export const TIMELINE_TYPES = [
  'PULL_REQUEST_COMMIT',
  'PULL_REQUEST_REVIEW',
  'BASE_REF_CHANGED_EVENT',
  'CONVERT_TO_DRAFT_EVENT',
  'HEAD_REF_FORCE_PUSHED_EVENT',
  'MERGED_EVENT',
  'READY_FOR_REVIEW_EVENT',
  'REVIEW_REQUESTED_EVENT',
  'ISSUE_COMMENT',
  'CLOSED_EVENT',
  'REOPENED_EVENT',
] as const

const PUSHED_COMMIT = /* GraphQL */ `
  oid
  abbreviatedOid
  messageHeadline
  authoredDate
  parents(first: 1) {
    nodes {
      oid
    }
  }
`

export const PR_QUERY = /* GraphQL */ `
  query KilnPr($owner: String!, $name: String!, $number: Int!) {
    rateLimit {
      cost
      remaining
      resetAt
    }
    viewer {
      login
    }
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        id
        number
        title
        body
        bodyHTML
        url
        isDraft
        state
        createdAt
        updatedAt
        author {
          login
        }
        repository {
          nameWithOwner
        }
        baseRefName
        headRefName
        baseRefOid
        headRefOid
        isCrossRepository
        reviewDecision
        viewerLatestReview {
          state
        }
        mergeable
        mergeStateStatus
        additions
        deletions
        changedFiles
        stack {
          number
          size
          baseRefName
          entries(first: 20) {
            nodes {
              position
              pullRequest {
                number
                title
                state
                isDraft
                headRefName
              }
            }
          }
        }
        stackEntry {
          position
        }
        statusCheckRollup {
          state
          contexts(first: 100) {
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
            nodes {
              __typename
              ... on CheckRun {
                databaseId
                name
                status
                conclusion
                detailsUrl
                startedAt
                completedAt
                checkSuite {
                  workflowRun {
                    databaseId
                    workflow {
                      name
                    }
                  }
                }
                annotations(first: 50) {
                  nodes {
                    path
                    annotationLevel
                    title
                    message
                    location {
                      start {
                        line
                      }
                      end {
                        line
                      }
                    }
                  }
                }
              }
              ... on StatusContext {
                context
                state
                description
                targetUrl
                createdAt
              }
            }
          }
        }
        labels(first: 20) {
          nodes {
            name
            color
          }
        }
        assignees(first: 10) {
          nodes {
            login
          }
        }
        latestReviews(first: 50) {
          nodes {
            author {
              login
            }
            state
            submittedAt
            commit {
              oid
            }
          }
        }
        commits(last: 100) {
          totalCount
          nodes {
            commit {
              oid
              abbreviatedOid
              messageHeadline
              committedDate
              authoredDate
              author {
                name
                user {
                  login
                }
              }
              statusCheckRollup {
                state
              }
            }
          }
        }
        timelineItems(last: 100, itemTypes: [${TIMELINE_TYPES.join(', ')}]) {
          totalCount
          nodes {
            __typename
            ... on PullRequestCommit {
              commit {
                oid
                abbreviatedOid
                messageHeadline
                committedDate
                author {
                  name
                  user {
                    login
                  }
                }
              }
            }
            ... on PullRequestReview {
              author {
                login
              }
              state
              submittedAt
              bodyHTML
              body
            }
            ... on IssueComment {
              author {
                login
              }
              createdAt
              bodyHTML
            }
            ... on HeadRefForcePushedEvent {
              actor {
                login
              }
              createdAt
              beforeCommit {
                ${PUSHED_COMMIT}
              }
              afterCommit {
                ${PUSHED_COMMIT}
              }
            }
            ... on ReviewRequestedEvent {
              actor {
                login
              }
              createdAt
              requestedReviewer {
                ... on User {
                  login
                }
                ... on Team {
                  name
                }
              }
            }
            ... on ReadyForReviewEvent {
              actor {
                login
              }
              createdAt
            }
            ... on ConvertToDraftEvent {
              actor {
                login
              }
              createdAt
            }
            ... on ClosedEvent {
              actor {
                login
              }
              createdAt
            }
            ... on ReopenedEvent {
              actor {
                login
              }
              createdAt
            }
            ... on MergedEvent {
              actor {
                login
              }
              createdAt
              mergeRefName
              mergeCommit: commit {
                abbreviatedOid
              }
            }
            ... on BaseRefChangedEvent {
              actor {
                login
              }
              createdAt
              previousRefName
              currentRefName
            }
          }
        }
        reviewThreads(first: 100) {
          totalCount
          nodes {
            id
            path
            line
            startLine
            originalLine
            diffSide
            isResolved
            isOutdated
            subjectType
            comments(first: 20) {
              totalCount
              nodes {
                id
                author {
                  login
                }
                bodyText
                createdAt
              }
            }
          }
        }
        files(first: 100) {
          totalCount
          nodes {
            path
            additions
            deletions
            changeType
            viewerViewedState
          }
        }
      }
    }
  }
`

/**
 * The history of the reviewed commit, when a force push took it out of the pull request. The
 * patch IDs of these commits tell a restacked copy from a new change (DEC-21).
 */
export const PR_HISTORY_QUERY = /* GraphQL */ `
  query KilnPrHistory($owner: String!, $name: String!, $oid: GitObjectID!, $first: Int!) {
    rateLimit {
      cost
      remaining
      resetAt
    }
    repository(owner: $owner, name: $name) {
      object(oid: $oid) {
        ... on Commit {
          history(first: $first) {
            nodes {
              oid
            }
          }
        }
      }
    }
  }
`

export interface Login {
  login: string
}

export interface PushedCommit {
  oid: string
  abbreviatedOid: string
  messageHeadline: string
  authoredDate: string
  parents: { nodes: { oid: string }[] }
}

export interface CommitNode {
  oid: string
  abbreviatedOid: string
  messageHeadline: string
  committedDate: string
  authoredDate?: string
  author: { name: string | null; user: Login | null } | null
  statusCheckRollup?: { state: NonNullable<ListNode['statusCheckRollup']>['state'] } | null
}

export interface AnnotationNode {
  path: string
  annotationLevel: WireOf<typeof CheckAnnotationLevel> | null
  title: string | null
  message: string
  location: { start: { line: number }; end: { line: number } }
}

export type ContextNode =
  | {
      __typename: 'CheckRun'
      databaseId: number | null
      name: string
      status: WireOf<typeof CheckStatus>
      conclusion: WireOf<typeof CheckConclusion> | null
      detailsUrl: string | null
      startedAt: string | null
      completedAt: string | null
      checkSuite: {
        workflowRun: { databaseId: number | null; workflow: { name: string } } | null
      } | null
      annotations: { nodes: AnnotationNode[] } | null
    }
  | {
      __typename: 'StatusContext'
      context: string
      state: WireOf<typeof StatusState>
      description: string | null
      targetUrl: string | null
      createdAt: string
    }

interface Dated {
  actor: Login | null
  createdAt: string
}

export type TimelineNode =
  | { __typename: 'PullRequestCommit'; commit: CommitNode }
  | {
      __typename: 'PullRequestReview'
      author: Login | null
      state: WireOf<typeof ReviewState>
      submittedAt: string | null
      bodyHTML: string
      /** The Markdown of the review. bodyHTML has no HTML comment, so the polish marker is only here. */
      body: string
    }
  | { __typename: 'IssueComment'; author: Login | null; createdAt: string; bodyHTML: string }
  | ({
      __typename: 'HeadRefForcePushedEvent'
      beforeCommit: PushedCommit | null
      afterCommit: PushedCommit | null
    } & Dated)
  | ({
      __typename: 'ReviewRequestedEvent'
      requestedReviewer: { login?: string; name?: string } | null
    } & Dated)
  | ({ __typename: 'ReadyForReviewEvent' } & Dated)
  | ({ __typename: 'ConvertToDraftEvent' } & Dated)
  | ({ __typename: 'ClosedEvent' } & Dated)
  | ({ __typename: 'ReopenedEvent' } & Dated)
  | ({
      __typename: 'MergedEvent'
      mergeRefName: string | null
      mergeCommit: { abbreviatedOid: string } | null
    } & Dated)
  | ({ __typename: 'BaseRefChangedEvent'; previousRefName: string; currentRefName: string } & Dated)

export interface ThreadNode {
  id: string
  path: string
  line: number | null
  startLine: number | null
  originalLine: number | null
  diffSide: 'LEFT' | 'RIGHT'
  isResolved: boolean
  isOutdated: boolean
  subjectType: 'FILE' | 'LINE'
  comments: {
    totalCount: number
    nodes: { id: string; author: Login | null; bodyText: string; createdAt: string }[]
  }
}

export interface FileNode {
  path: string
  additions: number
  deletions: number
  changeType: 'ADDED' | 'CHANGED' | 'COPIED' | 'DELETED' | 'MODIFIED' | 'RENAMED'
  viewerViewedState: 'DISMISSED' | 'UNVIEWED' | 'VIEWED'
}

/** The pull request of the PR query, as GitHub gives it. It has each field of a list node. */
export interface PrNode extends Omit<ListNode, 'stack' | 'statusCheckRollup'> {
  bodyHTML: string
  createdAt: string
  changedFiles: number
  stack?: {
    number: number
    size: number
    baseRefName: string
    entries: {
      nodes: {
        position: number
        pullRequest: {
          number: number
          title: string
          state: ListNode['state']
          isDraft: boolean
          headRefName: string
        }
      }[]
    }
  } | null
  statusCheckRollup: {
    state: NonNullable<ListNode['statusCheckRollup']>['state']
    contexts: CheckCounts & { nodes: ContextNode[] }
  } | null
  labels: { nodes: { name: string; color: string }[] }
  assignees: { nodes: Login[] }
  latestReviews: {
    nodes: {
      author: Login | null
      state: string
      submittedAt: string | null
      commit: { oid: string } | null
    }[]
  }
  commits: { totalCount: number; nodes: { commit: CommitNode }[] }
  timelineItems: { totalCount: number; nodes: TimelineNode[] }
  reviewThreads: { totalCount: number; nodes: ThreadNode[] }
  files: { totalCount: number; nodes: FileNode[] }
}

export interface PrData {
  viewer: Login
  repository: { pullRequest: PrNode | null } | null
}

export interface PrHistoryData {
  repository: { object: { history?: { nodes: { oid: string }[] } } | null } | null
}
