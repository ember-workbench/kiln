// The model of the PR frame (FR-9): one pull request, as the header, the tabs, the stack rail and
// the plan panel read it. It comes from one answer of the PR query of @kiln/github.
import { PullRequestState, type PrNode, type ThreadNode, type Read } from '@kiln/github'
import { toPullRequest, type PullRequest } from '@kiln/stacks'
import { checksOf, failedRunsOf, type Checks } from './checks.ts'
import { timelineOf, type TimelineItem } from './timeline.ts'
import { TimelineKind } from './enums.ts'

/** One pull request of the stack rail. */
export interface RailEntry {
  position: number
  number: number
  title: string
  state: PullRequestState
  isDraft: boolean
  head: string
}

export interface FrameCommit {
  oid: string
  short: string
  headline: string
  author: string
  at: string
}

export interface Thread {
  id: string
  path: string
  /** The line at the head, or null when the thread is outdated. */
  line: number | null
  startLine: number | null
  originalLine: number | null
  side: 'LEFT' | 'RIGHT'
  resolved: boolean
  outdated: boolean
  comments: { id: string; author: string; body: string; at: string }[]
  total: number
}

export interface FrameFile {
  path: string
  additions: number
  deletions: number
  change: string
  viewed: boolean
}

export interface PrFrame {
  /** The pull request of the list: the header shows its four signals. */
  pr: PullRequest
  owner: string
  name: string
  viewer: string
  state: PullRequestState
  createdAt: string
  /** The description as GitHub renders it. The page filters it with `safeHtml`. */
  bodyHtml: string
  headOid: string
  baseOid: string
  additions: number
  deletions: number
  labels: { name: string; color: string }[]
  assignees: string[]
  /** The stack rail, top first. Empty when the pull request is in no GitHub stack. */
  rail: RailEntry[]
  /** For example "2 of 4 in stack #12", or null. */
  positionText: string | null
  timeline: TimelineItem[]
  /** Oldest first. */
  commits: FrameCommit[]
  /** The commit of the last review of the viewer, or null. */
  reviewedOid: string | null
  checks: Checks
  threads: Thread[]
  files: FrameFile[]
  counts: { conversation: number; commits: number; checks: number; files: number }
  /** The nodes of the answer that Kiln cannot read, and left out (rebuild WI-6). */
  unreadable: number
}

const author = (commit: {
  author: { name: string | null; user: { login: string } | null } | null
}) => commit.author?.user?.login ?? commit.author?.name ?? 'unknown'

function thread(node: Read<ThreadNode>): Thread {
  return {
    id: node.id,
    path: node.path,
    line: node.line,
    startLine: node.startLine,
    originalLine: node.originalLine,
    side: node.diffSide,
    resolved: node.isResolved,
    outdated: node.isOutdated,
    comments: node.comments.nodes.map(comment => ({
      id: comment.id,
      author: comment.author?.login ?? 'ghost',
      body: comment.bodyText,
      at: comment.createdAt,
    })),
    total: node.comments.totalCount,
  }
}

/** The state of a pull request. A state that GitHub adds later reads as open: no state word. */
const stateOf = (state: string): PullRequestState =>
  PullRequestState.valueFor(state) ?? PullRequestState.Open

type Entries = NonNullable<Read<PrNode>['stack']>['entries']['nodes']

/** The stack rail, top first. */
function railOf(entries: Entries): RailEntry[] {
  return entries
    .map(entry => ({
      position: entry.position,
      number: entry.pullRequest.number,
      title: entry.pullRequest.title,
      state: stateOf(entry.pullRequest.state),
      isDraft: entry.pullRequest.isDraft,
      head: entry.pullRequest.headRefName,
    }))
    .sort((a, b) => b.position - a.position)
}

/** Puts one item for the failed checks of the head commit into the timeline. */
function addFailedChecks(timeline: TimelineItem[], node: Read<PrNode>): void {
  // One item for the head commit: a matrix of 30 failed jobs is one line, "3 checks failed on".
  const failed = failedRunsOf(node)
  if (failed.length === 0) return
  const at = failed.map(run => run.at).reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a))
  // The item goes after the last item of GitHub that comes before it in time.
  const after = timeline.findLastIndex(item => Date.parse(item.at) <= Date.parse(at))
  timeline.splice(after + 1, 0, {
    kind: TimelineKind.Check,
    at,
    actor: null,
    text: failed.length === 1 ? failed[0]!.name : `${failed.length} checks`,
    short: node.headRefOid.slice(0, 7),
  })
}

const frameCommit = ({ commit }: Read<PrNode>['commits']['nodes'][number]): FrameCommit => ({
  oid: commit.oid,
  short: commit.abbreviatedOid,
  headline: commit.messageHeadline,
  author: author(commit),
  at: commit.committedDate,
})

const frameFile = (file: Read<PrNode>['files']['nodes'][number]): FrameFile => ({
  path: file.path,
  additions: file.additions,
  deletions: file.deletions,
  change: file.changeType,
  viewed: file.viewerViewedState === 'VIEWED',
})

const inConversation = (item: TimelineItem) =>
  item.kind === TimelineKind.Comment ||
  item.kind === TimelineKind.Review ||
  item.kind === TimelineKind.Check

/** The commit of the last review of the viewer that is sent, or null. */
function reviewedOidOf(node: Read<PrNode>, viewer: string): string | null {
  const review = node.latestReviews.nodes.find(
    review => review.author?.login === viewer && review.state !== 'PENDING',
  )
  return review?.commit?.oid ?? null
}

function countsOf(node: Read<PrNode>, timeline: TimelineItem[], checks: Checks) {
  return {
    conversation: timeline.filter(inConversation).length,
    commits: node.commits.totalCount,
    checks: checks.groups.reduce((count, group) => count + group.jobs.length, 0),
    files: node.changedFiles,
  }
}

/** The fields of the header of the frame. */
function headerOf(node: Read<PrNode>) {
  const [owner = '', name = ''] = node.repository.nameWithOwner.split('/')
  return {
    owner,
    name,
    state: stateOf(node.state),
    createdAt: node.createdAt,
    bodyHtml: node.bodyHTML,
    headOid: node.headRefOid,
    baseOid: node.baseRefOid,
    additions: node.additions,
    deletions: node.deletions,
    labels: node.labels.nodes.map(label => ({ name: label.name, color: label.color })),
    assignees: node.assignees.nodes.map(user => user.login),
  }
}

/**
 * The PR frame of one answer. `heads` gives the pull request of a head branch, so that a restack
 * names the pull request below (the list knows the branch chains). `behindBy` comes from the list.
 */
export function fromPrNode(
  node: Read<PrNode>,
  viewer: string,
  heads: Map<string, number> = new Map(),
  behindBy: number | null = null,
): PrFrame {
  const entries = node.stack?.entries.nodes ?? []
  const allHeads = new Map(heads)
  for (const entry of entries) allHeads.set(entry.pullRequest.headRefName, entry.pullRequest.number)
  const pr = toPullRequest(node, behindBy)
  const timeline = timelineOf(node, allHeads)
  addFailedChecks(timeline, node)
  const checks = checksOf(node)
  const { stack } = pr
  return {
    pr,
    viewer,
    ...headerOf(node),
    rail: railOf(entries),
    positionText: stack ? `${stack.position} of ${stack.size} in stack #${stack.number}` : null,
    timeline,
    commits: node.commits.nodes.map(frameCommit),
    reviewedOid: reviewedOidOf(node, viewer),
    checks,
    threads: node.reviewThreads.nodes.map(thread),
    files: node.files.nodes.map(frameFile),
    counts: countsOf(node, timeline, checks),
    unreadable: 0,
  }
}

export { author as commitAuthor }
