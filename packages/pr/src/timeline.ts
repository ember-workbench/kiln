// The timeline of the Conversation tab (FR-10): commits, force pushes, reviews, comments, review
// requests and state changes, with one text for each.
import type { PrNode, PushedCommit, Read, TimelineNode } from '@kiln/github'
import { TimelineKind } from './enums.ts'

export interface TimelineItem {
  kind: TimelineKind
  at: string
  /** The login of the person, or null when GitHub does not give one. */
  actor: string | null
  text: string
  /** The body of a review or a comment, as GitHub renders it. The page filters it. */
  html?: string
  /** The short SHA of a commit. */
  short?: string
  oid?: string
  /** The polish round of a review with the marker of skillsaw (FR-16 of the ladders PRD). */
  round?: number
}

const MARKER = /<!-- skillsaw:polish (\{.*?\}) -->/

/**
 * The round in the polish marker of a review body, or null. The marker is the HTML comment of
 * polishMarker in packages/cli/src/polish/review.ts of skillsaw: `{"round": 2, "report": "..."}`.
 */
export function polishRoundOf(body: string): number | null {
  const json = MARKER.exec(body)?.[1]
  if (json === undefined) return null
  try {
    const round = (JSON.parse(json) as { round?: unknown }).round
    return typeof round === 'number' && Number.isInteger(round) ? round : null
  } catch {
    return null
  }
}

const REVIEW_TEXT: Record<string, string> = {
  APPROVED: 'Approved',
  CHANGES_REQUESTED: 'Requested changes',
  COMMENTED: 'Commented',
  DISMISSED: 'Dismissed review',
}

/**
 * A force push is a restack when the head commit keeps its message and its author date, and gets
 * a new parent: `gh stack rebase` moves the commits onto the new base, and changes no commit.
 * An amend keeps the parent. An edit of the message changes the message. FW-2 checks the rule
 * on real stacks before WI-4.
 */
export function isRestack(
  before: Read<PushedCommit> | null,
  after: Read<PushedCommit> | null,
): boolean {
  if (before === null || after === null) return false
  return (
    before.messageHeadline === after.messageHeadline &&
    before.authoredDate === after.authoredDate &&
    before.parents.nodes[0]?.oid !== after.parents.nodes[0]?.oid
  )
}

type EventOf<T extends TimelineNode['__typename']> = Extract<Read<TimelineNode>, { __typename: T }>
type StateEvent = Exclude<
  Read<TimelineNode>,
  EventOf<
    | 'PullRequestCommit'
    | 'HeadRefForcePushedEvent'
    | 'PullRequestReview'
    | 'IssueComment'
    | 'ReviewRequestedEvent'
  >
>

function item(
  node: Read<TimelineNode>,
  base: string,
  heads: Map<string, number>,
): TimelineItem | null {
  switch (node.__typename) {
    case 'PullRequestCommit':
      return commitItem(node)
    case 'HeadRefForcePushedEvent':
      return pushItem(node, base, heads)
    case 'PullRequestReview':
      return reviewItem(node)
    case 'IssueComment':
      return {
        kind: TimelineKind.Comment,
        at: node.createdAt,
        actor: node.author?.login ?? null,
        text: 'Commented',
        html: node.bodyHTML,
      }
    case 'ReviewRequestedEvent':
      return requestItem(node)
    default:
      return stateItem(node)
  }
}

function commitItem({ commit }: EventOf<'PullRequestCommit'>): TimelineItem {
  return {
    kind: TimelineKind.Commit,
    at: commit.committedDate,
    actor: commit.author?.user?.login ?? commit.author?.name ?? null,
    text: commit.messageHeadline,
    short: commit.abbreviatedOid,
    oid: commit.oid,
  }
}

function pushItem(
  node: EventOf<'HeadRefForcePushedEvent'>,
  base: string,
  heads: Map<string, number>,
): TimelineItem {
  const actor = node.actor?.login ?? null
  if (isRestack(node.beforeCommit, node.afterCommit)) {
    const below = heads.get(base)
    return {
      kind: TimelineKind.Restack,
      at: node.createdAt,
      actor,
      text: `Restacked onto ${below === undefined ? base : `#${below}`}`,
    }
  }
  return {
    kind: TimelineKind.ForcePush,
    at: node.createdAt,
    actor,
    text: `Force-pushed ${node.beforeCommit?.abbreviatedOid ?? 'a commit'} to ${node.afterCommit?.abbreviatedOid ?? 'a commit'}`,
  }
}

function reviewItem(node: EventOf<'PullRequestReview'>): TimelineItem | null {
  const text = REVIEW_TEXT[node.state]
  if (node.submittedAt === null || text === undefined) return null
  const round = polishRoundOf(node.body)
  return {
    kind: TimelineKind.Review,
    at: node.submittedAt,
    actor: node.author?.login ?? null,
    text,
    html: node.bodyHTML,
    ...(round === null ? {} : { round }),
  }
}

function requestItem(node: EventOf<'ReviewRequestedEvent'>): TimelineItem {
  const reviewer = node.requestedReviewer?.login ?? node.requestedReviewer?.name ?? 'a reviewer'
  return {
    kind: TimelineKind.Request,
    at: node.createdAt,
    actor: node.actor?.login ?? null,
    text: `Requested a review from ${reviewer}`,
  }
}

function stateItem(node: StateEvent): TimelineItem {
  switch (node.__typename) {
    case 'ReadyForReviewEvent':
      return state(node, 'Marked as ready for review')
    case 'ConvertToDraftEvent':
      return state(node, 'Converted to a draft')
    case 'ClosedEvent':
      return state(node, 'Closed')
    case 'ReopenedEvent':
      return state(node, 'Reopened')
    case 'MergedEvent':
      return state(node, mergeText(node))
    case 'BaseRefChangedEvent':
      return state(node, `Changed the base from ${node.previousRefName} to ${node.currentRefName}`)
  }
}

function mergeText(node: EventOf<'MergedEvent'>): string {
  const commit = node.mergeCommit?.abbreviatedOid ?? ''
  return `Merged ${commit} into ${node.mergeRefName ?? 'the base'}`.replace('  ', ' ')
}

function state(node: { actor: { login: string } | null; createdAt: string }, text: string) {
  return { kind: TimelineKind.State, at: node.createdAt, actor: node.actor?.login ?? null, text }
}

/** The items of the timeline, in the order of GitHub. `heads` gives the pull request of a branch. */
export function timelineOf(node: Read<PrNode>, heads: Map<string, number>): TimelineItem[] {
  return node.timelineItems.nodes
    .map(timelineNode => item(timelineNode, node.baseRefName, heads))
    .filter(entry => entry !== null)
}
