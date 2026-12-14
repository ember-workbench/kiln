// The value classes of the answers of the list query and of the PR query (rebuild WI-6). Each
// class names each field of its wire interface in queries/list.ts and queries/pr.ts, and the
// type checker compares the two. The enums stay wire strings: the mappers read them with
// `valueFor`, so a new value of GitHub reads as Unknown.
import type { CheckCounts, ListData, ListNode } from './queries/list.ts'
import type {
  AnnotationNode,
  CommitNode,
  ContextNode,
  FileNode,
  Login,
  PrData,
  PrNode,
  PushedCommit,
  ThreadNode,
  TimelineNode,
} from './queries/pr.ts'
import {
  bool,
  defineValue,
  nodes,
  num,
  one,
  orMissing,
  orNull,
  orNullOrMissing,
  poly,
  searchNodes,
  text,
  type FieldsOf,
} from './values.ts'

type Of<U, K> = Extract<U, { __typename: K }>
type Nodes<W> = W extends { nodes: (infer Item)[] } ? Item : never

const LoginValue = defineValue<Login>('login', { login: text() })
const OidValue = defineValue<{ oid: string }>('oid', { oid: text() })
/** The rollup of a commit of the PR frame: its state only. */
const RollupValue = defineValue<{ state: NonNullable<ListNode['statusCheckRollup']>['state'] }>(
  'rollup',
  { state: text() },
)

const StateCountValue = defineValue<{ state: string; count: number }>('state-count', {
  state: text(),
  count: num(),
})

/** The counts of the checks of a head, in the list and in the PR frame. */
const COUNTS: FieldsOf<CheckCounts> = {
  checkRunCount: num(),
  checkRunCountsByState: orNull(nodes(one(StateCountValue))),
  statusContextCount: num(),
  statusContextCountsByState: orNull(nodes(one(StateCountValue))),
}

/* The list query ---------------------------------------------------------------------------- */

const EntryValue = defineValue<NonNullable<ListNode['stackEntry']>>('stack-entry', {
  position: num(),
})

const SHARED: FieldsOf<Omit<ListNode, 'stack' | 'stackEntry' | 'statusCheckRollup'>> = {
  id: text(),
  number: num(),
  title: text(),
  body: text(),
  url: text(),
  isDraft: bool(),
  state: text(),
  updatedAt: text(),
  author: orNull(one(LoginValue)),
  repository: one(defineValue<ListNode['repository']>('repository', { nameWithOwner: text() })),
  baseRefName: text(),
  baseRefOid: text(),
  headRefName: text(),
  headRefOid: text(),
  isCrossRepository: bool(),
  additions: num(),
  deletions: num(),
  reviewDecision: orNull(text()),
  viewerLatestReview: orNull(
    one(
      defineValue<NonNullable<ListNode['viewerLatestReview']>>('viewer-review', { state: text() }),
    ),
  ),
  mergeable: text(),
  mergeStateStatus: text(),
}

export const ListNodeValue = defineValue<ListNode>('list-node', {
  ...SHARED,
  stack: orNullOrMissing(
    one(
      defineValue<NonNullable<ListNode['stack']>>('list-stack', {
        number: num(),
        size: num(),
        baseRefName: text(),
      }),
    ),
  ),
  stackEntry: orNullOrMissing(one(EntryValue)),
  statusCheckRollup: orNull(
    one(
      defineValue<NonNullable<ListNode['statusCheckRollup']>>('list-rollup', {
        state: text(),
        contexts: one(defineValue<CheckCounts>('check-counts', COUNTS)),
      }),
    ),
  ),
})

/** The answer of the list query. A pull request that Kiln cannot read is dropped (FR-8). */
export const ListAnswerValue = defineValue<ListData>('list-answer', {
  viewer: one(LoginValue),
  reviews: one(defineValue<ListData['reviews']>('review-count', { issueCount: num() })),
  inbox: one(defineValue<ListData['inbox']>('inbox-count', { issueCount: num() })),
  search: one(
    defineValue<ListData['search']>('search', {
      issueCount: num(),
      pageInfo: one(
        defineValue<ListData['search']['pageInfo']>('page-info', {
          hasNextPage: bool(),
          endCursor: orNull(text()),
        }),
      ),
      nodes: searchNodes(one(ListNodeValue)),
    }),
  ),
})

/* The PR query ------------------------------------------------------------------------------ */

type PrStack = NonNullable<PrNode['stack']>
type StackPr = Nodes<PrStack['entries']>['pullRequest']

const StackEntryValue = defineValue<Nodes<PrStack['entries']>>('pr-stack-entry', {
  position: num(),
  pullRequest: one(
    defineValue<StackPr>('pr-stack-pr', {
      number: num(),
      title: text(),
      state: text(),
      isDraft: bool(),
      headRefName: text(),
    }),
  ),
})

const PrStackValue = defineValue<PrStack>('pr-stack', {
  number: num(),
  size: num(),
  baseRefName: text(),
  entries: one(
    defineValue<PrStack['entries']>('pr-stack-entries', { nodes: nodes(one(StackEntryValue)) }),
  ),
})

const CommitValue = defineValue<CommitNode>('commit', {
  oid: text(),
  abbreviatedOid: text(),
  messageHeadline: text(),
  committedDate: text(),
  authoredDate: orMissing(text()),
  author: orNull(
    one(
      defineValue<NonNullable<CommitNode['author']>>('commit-author', {
        name: orNull(text()),
        user: orNull(one(LoginValue)),
      }),
    ),
  ),
  statusCheckRollup: orNullOrMissing(one(RollupValue)),
})

const PushedCommitValue = defineValue<PushedCommit>('pushed-commit', {
  oid: text(),
  abbreviatedOid: text(),
  messageHeadline: text(),
  authoredDate: text(),
  parents: one(defineValue<PushedCommit['parents']>('parents', { nodes: nodes(one(OidValue)) })),
})

const AnnotationValue = defineValue<AnnotationNode>('annotation', {
  path: text(),
  annotationLevel: orNull(text()),
  title: orNull(text()),
  message: text(),
  location: one(
    defineValue<AnnotationNode['location']>('location', {
      start: one(defineValue<{ line: number }>('line', { line: num() })),
      end: one(defineValue<{ line: number }>('line-end', { line: num() })),
    }),
  ),
})

type CheckRun = Of<ContextNode, 'CheckRun'>
type CheckSuite = NonNullable<CheckRun['checkSuite']>
type WorkflowRun = NonNullable<CheckSuite['workflowRun']>

const ContextValue = poly<ContextNode>({
  CheckRun: defineValue<CheckRun>('check-run', {
    __typename: text(),
    databaseId: orNull(num()),
    name: text(),
    status: text(),
    conclusion: orNull(text()),
    detailsUrl: orNull(text()),
    startedAt: orNull(text()),
    completedAt: orNull(text()),
    checkSuite: orNull(
      one(
        defineValue<CheckSuite>('check-suite', {
          workflowRun: orNull(
            one(
              defineValue<WorkflowRun>('workflow-run', {
                databaseId: orNull(num()),
                workflow: one(defineValue<WorkflowRun['workflow']>('workflow', { name: text() })),
              }),
            ),
          ),
        }),
      ),
    ),
    annotations: orNull(
      one(
        defineValue<NonNullable<CheckRun['annotations']>>('annotations', {
          nodes: nodes(one(AnnotationValue)),
        }),
      ),
    ),
  }),
  StatusContext: defineValue<Of<ContextNode, 'StatusContext'>>('status-context', {
    __typename: text(),
    context: text(),
    state: text(),
    description: orNull(text()),
    targetUrl: orNull(text()),
    createdAt: text(),
  }),
})

const DATED = { actor: orNull(one(LoginValue)), createdAt: text() }

const TimelineValue = poly<TimelineNode>({
  PullRequestCommit: defineValue<Of<TimelineNode, 'PullRequestCommit'>>('tl-commit', {
    __typename: text(),
    commit: one(CommitValue),
  }),
  PullRequestReview: defineValue<Of<TimelineNode, 'PullRequestReview'>>('tl-review', {
    __typename: text(),
    author: orNull(one(LoginValue)),
    state: text(),
    submittedAt: orNull(text()),
    bodyHTML: text(),
    body: text(),
  }),
  IssueComment: defineValue<Of<TimelineNode, 'IssueComment'>>('tl-comment', {
    __typename: text(),
    author: orNull(one(LoginValue)),
    createdAt: text(),
    bodyHTML: text(),
  }),
  HeadRefForcePushedEvent: defineValue<Of<TimelineNode, 'HeadRefForcePushedEvent'>>(
    'tl-force-push',
    {
      __typename: text(),
      ...DATED,
      beforeCommit: orNull(one(PushedCommitValue)),
      afterCommit: orNull(one(PushedCommitValue)),
    },
  ),
  ReviewRequestedEvent: defineValue<Of<TimelineNode, 'ReviewRequestedEvent'>>(
    'tl-review-requested',
    {
      __typename: text(),
      ...DATED,
      requestedReviewer: orNull(
        one(
          defineValue<{ login?: string; name?: string }>('reviewer', {
            login: orMissing(text()),
            name: orMissing(text()),
          }),
        ),
      ),
    },
  ),
  ReadyForReviewEvent: defineValue<Of<TimelineNode, 'ReadyForReviewEvent'>>('tl-ready', {
    __typename: text(),
    ...DATED,
  }),
  ConvertToDraftEvent: defineValue<Of<TimelineNode, 'ConvertToDraftEvent'>>('tl-draft', {
    __typename: text(),
    ...DATED,
  }),
  ClosedEvent: defineValue<Of<TimelineNode, 'ClosedEvent'>>('tl-closed', {
    __typename: text(),
    ...DATED,
  }),
  ReopenedEvent: defineValue<Of<TimelineNode, 'ReopenedEvent'>>('tl-reopened', {
    __typename: text(),
    ...DATED,
  }),
  MergedEvent: defineValue<Of<TimelineNode, 'MergedEvent'>>('tl-merged', {
    __typename: text(),
    ...DATED,
    mergeRefName: orNull(text()),
    mergeCommit: orNull(
      one(defineValue<{ abbreviatedOid: string }>('merge-commit', { abbreviatedOid: text() })),
    ),
  }),
  BaseRefChangedEvent: defineValue<Of<TimelineNode, 'BaseRefChangedEvent'>>('tl-base-changed', {
    __typename: text(),
    ...DATED,
    previousRefName: text(),
    currentRefName: text(),
  }),
})

const ThreadValue = defineValue<ThreadNode>('thread', {
  id: text(),
  path: text(),
  line: orNull(num()),
  startLine: orNull(num()),
  originalLine: orNull(num()),
  diffSide: text(),
  isResolved: bool(),
  isOutdated: bool(),
  subjectType: text(),
  comments: one(
    defineValue<ThreadNode['comments']>('thread-comments', {
      totalCount: num(),
      nodes: nodes(
        one(
          defineValue<Nodes<ThreadNode['comments']>>('thread-comment', {
            id: text(),
            author: orNull(one(LoginValue)),
            bodyText: text(),
            createdAt: text(),
          }),
        ),
      ),
    }),
  ),
})

const FileValue = defineValue<FileNode>('file', {
  path: text(),
  additions: num(),
  deletions: num(),
  changeType: text(),
  viewerViewedState: text(),
})

type Rollup = NonNullable<PrNode['statusCheckRollup']>

export const PrNodeValue = defineValue<PrNode>('pr-node', {
  ...SHARED,
  bodyHTML: text(),
  createdAt: text(),
  changedFiles: num(),
  stack: orNullOrMissing(one(PrStackValue)),
  stackEntry: orNullOrMissing(one(EntryValue)),
  statusCheckRollup: orNull(
    one(
      defineValue<Rollup>('pr-rollup', {
        state: text(),
        contexts: one(
          defineValue<Rollup['contexts']>('contexts', { ...COUNTS, nodes: nodes(ContextValue) }),
        ),
      }),
    ),
  ),
  labels: one(
    defineValue<PrNode['labels']>('labels', {
      nodes: nodes(
        one(defineValue<Nodes<PrNode['labels']>>('label', { name: text(), color: text() })),
      ),
    }),
  ),
  assignees: one(defineValue<PrNode['assignees']>('assignees', { nodes: nodes(one(LoginValue)) })),
  latestReviews: one(
    defineValue<PrNode['latestReviews']>('latest-reviews', {
      nodes: nodes(
        one(
          defineValue<Nodes<PrNode['latestReviews']>>('latest-review', {
            author: orNull(one(LoginValue)),
            state: text(),
            submittedAt: orNull(text()),
            commit: orNull(one(OidValue)),
          }),
        ),
      ),
    }),
  ),
  commits: one(
    defineValue<PrNode['commits']>('commits', {
      totalCount: num(),
      nodes: nodes(
        one(defineValue<Nodes<PrNode['commits']>>('commit-edge', { commit: one(CommitValue) })),
      ),
    }),
  ),
  timelineItems: one(
    defineValue<PrNode['timelineItems']>('timeline', {
      totalCount: num(),
      nodes: nodes(TimelineValue),
    }),
  ),
  reviewThreads: one(
    defineValue<PrNode['reviewThreads']>('threads', {
      totalCount: num(),
      nodes: nodes(one(ThreadValue)),
    }),
  ),
  files: one(
    defineValue<PrNode['files']>('files', { totalCount: num(), nodes: nodes(one(FileValue)) }),
  ),
})

/** The answer of the PR query. A node of a list that Kiln cannot read is dropped (FR-8). */
export const PrAnswerValue = defineValue<PrData>('pr-answer', {
  viewer: one(LoginValue),
  repository: orNull(
    one(
      defineValue<NonNullable<PrData['repository']>>('pr-repository', {
        pullRequest: orNull(one(PrNodeValue)),
      }),
    ),
  ),
})
