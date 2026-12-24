// Recorded answers of the PR frame (WI-3), for the pull requests of Stack #12 in
// joegaudet/ember-lattice. The shapes are those of the PR query and of the REST description
// (packages/github). #226 has a restack onto #224 before the review of joegaudet, and two
// commits after it. #229 has a failed job with an annotation and a log of 250 lines.
import type {
  CheckCounts,
  CommitNode,
  ContextNode,
  DiffEntry,
  GraphQLAnswer,
  ListNode,
  PrData,
  PrNode,
  PushedCommit,
  ThreadNode,
  TimelineNode,
} from '@kiln/github'
import { kilnStack3Nodes, stack12Nodes, stack5Nodes } from './fixtures.ts'
import { insightPr147 } from './insight-fixtures.ts'

const REPO = 'joegaudet/ember-lattice'
export const oid = (seed: string) => seed.padEnd(40, '0')

/** A commit of a pull request, with green checks. */
export function commit(
  seed: string,
  headline: string,
  at: string,
  login = 'joegaudet',
): CommitNode {
  return {
    oid: oid(seed),
    abbreviatedOid: seed.slice(0, 7),
    messageHeadline: headline,
    committedDate: at,
    authoredDate: at,
    author: { name: 'Joe Gaudet', user: { login } },
    statusCheckRollup: { state: 'SUCCESS' },
  }
}

/** The commits of #226 now: two that the restack copied, then two after the review. */
export const COMMITS_226 = [
  commit('c1aaaaa', 'Port the virtualizer tests', '2026-12-03T09:10:00Z'),
  commit('c2aaaaa', 'Port the measure tests', '2026-12-03T09:10:00Z'),
  commit('c3bbbbb', 'Fix the scroll offset test', '2026-12-04T08:00:00Z'),
  commit('c4bbbbb', 'Port the range extractor tests', '2026-12-04T08:30:00Z'),
]

const pushed = (
  seed: string,
  headline: string,
  authored: string,
  parent: string,
): PushedCommit => ({
  oid: oid(seed),
  abbreviatedOid: seed.slice(0, 7),
  messageHeadline: headline,
  authoredDate: authored,
  parents: { nodes: [{ oid: oid(parent) }] },
})

function timeline226(): TimelineNode[] {
  return [
    {
      __typename: 'PullRequestCommit',
      commit: commit('o1aaaaa', 'Port the virtualizer tests', '2026-12-02T15:00:00Z'),
    },
    {
      __typename: 'PullRequestCommit',
      commit: commit('o2aaaaa', 'Port the measure tests', '2026-12-02T15:20:00Z'),
    },
    {
      __typename: 'ReviewRequestedEvent',
      actor: { login: 'joegaudet' },
      createdAt: '2026-12-02T15:30:00Z',
      requestedReviewer: { login: 'octo-reviewer' },
    },
    {
      // gh stack rebase --upstack: the same head commit, on the new head of #224.
      __typename: 'HeadRefForcePushedEvent',
      actor: { login: 'joegaudet' },
      createdAt: '2026-12-03T09:10:00Z',
      beforeCommit: pushed('o2aaaaa', 'Port the measure tests', '2026-12-02T15:20:00Z', 'o1aaaaa'),
      afterCommit: pushed('c2aaaaa', 'Port the measure tests', '2026-12-02T15:20:00Z', 'c1aaaaa'),
    },
    {
      __typename: 'PullRequestReview',
      author: { login: 'joegaudet' },
      state: 'COMMENTED',
      submittedAt: '2026-12-03T10:00:00Z',
      bodyHTML: '<p>Note for the reviewers: the measure tests need jsdom.</p>',
      body: 'Note for the reviewers: the measure tests need jsdom.',
    },
    { __typename: 'PullRequestCommit', commit: COMMITS_226[2]! },
    { __typename: 'PullRequestCommit', commit: COMMITS_226[3]! },
    {
      __typename: 'IssueComment',
      author: { login: 'octo-reviewer' },
      createdAt: '2026-12-04T09:00:00Z',
      bodyHTML: '<p>Looks good. Please keep <code>measure()</code> pure.</p>',
    },
  ]
}

/**
 * The 7 commits of #144 (board PullRequest). The head of each polish round is a commit of the
 * branch, and the last one is the head of round 3.
 */
const COMMITS_144 = [
  commit('14400a1', 'Add the Playwright driver', '2026-12-03T08:00:00Z', 'dokafor'),
  commit('14400a2', 'Run Chromium, Firefox and WebKit', '2026-12-03T09:00:00Z', 'dokafor'),
  commit('5c1d2aa', 'Start one browser for each worker', '2026-12-04T09:00:00Z', 'dokafor'),
  commit('14400a4', 'Lower the complexity of launch', '2026-12-04T10:00:00Z', 'dokafor'),
  commit('8e04b71', 'Check the trace path', '2026-12-05T09:00:00Z', 'dokafor'),
  commit('14400a6', 'Name the default timeout', '2026-12-06T09:00:00Z', 'dokafor'),
  commit('a1c9e02', 'Wait for the trace before close', '2026-12-06T10:00:00Z', 'dokafor'),
]

/** The 9 files of #144: the driver, its tests, and the report page of each polish round. */
const FILES_144: Array<[string, DiffEntry['status'], number, number, boolean]> = [
  ['packages/playwright/src/driver.ts', 'added', 164, 0, true],
  ['packages/playwright/src/launch.ts', 'added', 58, 0, true],
  ['packages/playwright/src/trace.ts', 'added', 41, 0, true],
  ['packages/playwright/src/viewport.ts', 'added', 22, 0, true],
  ['packages/playwright/tests/driver.test.ts', 'added', 71, 0, true],
  ['packages/playwright/tests/trace.test.ts', 'added', 30, 0, true],
  ['docs/quality/2026-12-04-feat-playwright-driver/index.html', 'added', 9, 0, true],
  ['docs/quality/2026-12-05-feat-playwright-driver/index.html', 'added', 9, 0, true],
  ['docs/quality/2026-12-06-feat-playwright-driver/index.html', 'added', 8, 38, true],
]

/** The comments of #144 between its polish rounds: with the 3 reviews of the rounds, 6 items. */
const COMMENTS_144: TimelineNode[] = [
  ['joegaudet', '2026-12-04T11:00:00Z', 'Does the driver start one browser for each worker now?'],
  ['dokafor', '2026-12-04T11:30:00Z', 'Yes, round 2 checks it.'],
  ['joegaudet', '2026-12-06T11:00:00Z', 'Ready for a review after round 3.'],
].map(([login, createdAt, text]) => ({
  __typename: 'IssueComment' as const,
  author: { login: login! },
  createdAt: createdAt!,
  bodyHTML: `<p>${text}</p>`,
}))

/** A job of GitHub Actions in the workflow CI of the repo. A null conclusion is a job that runs. */
// skillsaw-exempt CQ-PARAM: a public fixture; the tests of other packages call it with these parameters
export function job(
  id: number,
  name: string,
  conclusion: 'SUCCESS' | 'FAILURE' | null,
  annotations: NonNullable<
    Extract<ContextNode, { __typename: 'CheckRun' }>['annotations']
  >['nodes'] = [],
  repo = REPO,
): ContextNode {
  return {
    __typename: 'CheckRun',
    databaseId: id,
    name,
    status: conclusion === null ? 'IN_PROGRESS' : 'COMPLETED',
    conclusion,
    detailsUrl: `https://github.com/${repo}/actions/runs/7001/job/${id}`,
    startedAt: '2026-12-04T08:31:00Z',
    completedAt: conclusion === null ? null : '2026-12-04T08:35:00Z',
    checkSuite: { workflowRun: { databaseId: 7001, workflow: { name: 'CI' } } },
    annotations: { nodes: annotations },
  }
}

/** The id of the failed job of #229. */
export const FAILED_JOB = 9001

/** The counts of the PR query for these contexts. The state of a run is its conclusion or status. */
export function countsOf(nodes: ContextNode[]): CheckCounts {
  const tally = (states: string[]) =>
    [...new Set(states)].map(state => ({ state, count: states.filter(s => s === state).length }))
  const runs = nodes.flatMap(n => (n.__typename === 'CheckRun' ? [n.conclusion ?? n.status] : []))
  const statuses = nodes.flatMap(n => (n.__typename === 'StatusContext' ? [n.state] : []))
  return {
    checkRunCount: runs.length,
    checkRunCountsByState: tally(runs),
    statusContextCount: statuses.length,
    statusContextCountsByState: tally(statuses),
  }
}

/** The 12 jobs of the CI of joegaudet/harnessed, in the order of the board PullRequest. */
const HARNESSED_JOBS = [
  'test / unit (node 24)',
  'test / unit (node 22)',
  'lint',
  'typecheck',
  'format',
  'build',
  'e2e (chromium)',
  'e2e (firefox)',
  'e2e (webkit)',
  'guide',
  'size',
  'smoke',
]

/**
 * The checks of Stack #5, as the list counts them (board Main): #141 has 11 green jobs, #142
 * fails e2e (webkit) of 12, #144 has 12 green jobs, and the 4 jobs of #145 run.
 */
function harnessedContexts(number: number): ContextNode[] {
  const count = number === 141 ? 11 : number === 145 ? 4 : 12
  return HARNESSED_JOBS.slice(0, count).map((name, i) =>
    job(
      number * 100 + i,
      name,
      number === 145 ? null : number === 142 && name === 'e2e (webkit)' ? 'FAILURE' : 'SUCCESS',
      [],
      'joegaudet/harnessed',
    ),
  )
}

function contexts(number: number): ContextNode[] {
  if ([141, 142, 144, 145].includes(number)) return harnessedContexts(number)
  // Board Main: the failed check of #229 ends 6 h before the clock of the stories.
  const unit24 =
    number === 229
      ? {
          ...job(FAILED_JOB, 'test (chrome)', 'FAILURE', [
            {
              path: 'packages/virtual/tests/measure.test.ts',
              annotationLevel: 'FAILURE',
              title: 'measure > reads the size of a row',
              message: 'AssertionError: expected 0 to be 32',
              location: { start: { line: 40 }, end: { line: 40 } },
            },
          ]),
          completedAt: '2026-12-04T08:02:00Z',
        }
      : job(9000 + number, 'test / unit (node 24)', number === 231 ? null : 'SUCCESS')
  return [
    unit24,
    job(8000 + number, 'test / unit (node 22)', 'SUCCESS'),
    job(7000 + number, 'lint', 'SUCCESS'),
    job(6000 + number, 'typecheck', 'SUCCESS'),
  ]
}

/** The threads of #226: an open one, and one that is out of date. */
const THREADS_226: ThreadNode[] = [
  {
    id: 'PRRT_1',
    path: 'packages/virtual/src/virtualizer.ts',
    line: 12,
    startLine: null,
    originalLine: 12,
    diffSide: 'RIGHT',
    isResolved: false,
    isOutdated: false,
    subjectType: 'LINE',
    comments: {
      totalCount: 2,
      nodes: [
        {
          id: 'C1',
          author: { login: 'octo-reviewer' },
          bodyText: 'Why 32 here?',
          createdAt: '2026-12-04T09:01:00Z',
        },
        {
          id: 'C2',
          author: { login: 'joegaudet' },
          bodyText: 'The default row height.',
          createdAt: '2026-12-04T09:05:00Z',
        },
      ],
    },
  },
  {
    id: 'PRRT_2',
    path: 'packages/virtual/src/index.ts',
    line: null,
    startLine: null,
    originalLine: 3,
    diffSide: 'RIGHT',
    isResolved: false,
    isOutdated: true,
    subjectType: 'LINE',
    comments: {
      totalCount: 1,
      nodes: [
        {
          id: 'C3',
          author: { login: 'octo-reviewer' },
          bodyText: 'Export the type too.',
          createdAt: '2026-12-03T11:00:00Z',
        },
      ],
    },
  },
]

const threads226 = () => structuredClone(THREADS_226)

/** One line of code for a patch. */
const code = (file: string, i: number) =>
  file.endsWith('.json')
    ? `  "line${i}": ${i},`
    : file.endsWith('.md')
      ? `| row ${i} | ported |`
      : `  expect(rows(${i})).toBe(${i * 32})`

/**
 * A patch of GitHub: hunks of 3 lines of context, then the removed lines, then the added lines.
 * The counts of each file give the counts of the patch.
 */
export function patchOf(file: string, additions: number, deletions: number): string {
  if (deletions === 0 && additions > 0 && file.includes('/tests/'))
    return [`@@ -0,0 +1,${additions} @@`, ...range(additions).map(i => `+${code(file, i)}`)].join(
      '\n',
    )
  const lines: string[] = []
  let left = deletions
  let right = additions
  let start = 1
  let shift = 0
  while (left > 0 || right > 0) {
    const del = Math.min(left, 10)
    const add = Math.min(right, 10)
    lines.push(`@@ -${start},${3 + del} +${start + shift},${3 + add} @@ export class Virtualizer {`)
    for (let i = 0; i < 3; i++) lines.push(` ${code(file, start + i)}`)
    for (let i = 0; i < del; i++) lines.push(`-${code(file, 1000 + start + i)}`)
    for (let i = 0; i < add; i++) lines.push(`+${code(file, 2000 + start + i)}`)
    left -= del
    right -= add
    shift += add - del
    start += 20
  }
  return lines.join('\n')
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1)

/** The 7 files of #226: 640 changed lines, and one file with no patch. */
export const FILES_226: Array<[string, DiffEntry['status'], number, number, boolean]> = [
  ['PORT_MAP.md', 'modified', 6, 0, true],
  ['packages/virtual/package.json', 'modified', 3, 1, true],
  ['packages/virtual/src/index.ts', 'modified', 12, 2, true],
  ['packages/virtual/src/virtualizer.ts', 'modified', 40, 12, true],
  ['packages/virtual/tests/fixtures/rows.json', 'added', 24, 0, false],
  ['packages/virtual/tests/measure.test.ts', 'added', 120, 0, true],
  ['packages/virtual/tests/virtualizer.test.ts', 'added', 420, 0, true],
]

/** The file of #229: board Main counts one changed file. */
const FILES_229: Array<[string, DiffEntry['status'], number, number, boolean]> = [
  ['packages/virtual/src/measure.ts', 'modified', 10, 2, true],
]

/** The REST answer of the files of #229 (pulls/list-files). */
export function files229(): DiffEntry[] {
  return FILES_229.map(([filename, status, additions, deletions]) => ({
    filename,
    status,
    additions,
    deletions,
    patch: patchOf(filename, additions, deletions),
    blob_url: `https://github.com/${REPO}/blob/${oid('2290000')}/${filename}`,
  }))
}

/** The REST answer of the files of #226 (pulls/list-files). */
export function files226(): DiffEntry[] {
  return FILES_226.map(([filename, status, additions, deletions, hasPatch]) => ({
    filename,
    status,
    additions,
    deletions,
    ...(hasPatch ? { patch: patchOf(filename, additions, deletions) } : {}),
    blob_url: `https://github.com/${REPO}/blob/${oid('c4bbbbb')}/${filename}`,
  }))
}

/** The REST answer of the files of #144 (pulls/list-files), at the head of round 3. */
export function files144(): DiffEntry[] {
  return FILES_144.map(([filename, status, additions, deletions]) => ({
    filename,
    status,
    additions,
    deletions,
    patch: patchOf(filename, additions, deletions),
    blob_url: `https://github.com/joegaudet/harnessed/blob/${oid('a1c9e02')}/${filename}`,
  }))
}

/** The date, the record line and the test count of each polish round of #144. */
const ROUNDS_144: Array<[string, string, number]> = [
  ['2026-12-04', '1 fixed, 3 not fixed', 198],
  ['2026-12-05', '2 fixed, 1 accepted, 1 not fixed', 205],
  ['2026-12-06', '2 fixed', 211],
]

type Gate = [command: string, result: string]

/** The review of a round as GitHub renders it. */
const roundHtml = (round: number, line: string, gates: Gate[]) =>
  [
    `<h3 dir="auto">Polish round ${round} of 3 · level medium</h3>`,
    `<p dir="auto">${line}.</p>`,
    '<details><summary>Gates (3)</summary>',
    '<div class="markdown-heading" dir="auto"><h4 tabindex="-1" class="heading-element" dir="auto">Gates</h4></div>',
    '<markdown-accessiblity-table><table><thead><tr><th>Command</th><th>Result</th></tr></thead><tbody>',
    ...gates.map(
      ([command, result]) => `<tr><td><code>${command}</code></td><td>${result}</td></tr>`,
    ),
    '</tbody></table></markdown-accessiblity-table></details>',
  ].join('\n')

/** The review of a round as Markdown, before its marker. */
const roundText = (round: number, line: string, gates: Gate[]) =>
  [
    `### Polish round ${round} of 3 · level medium`,
    '',
    `${line}.`,
    '',
    '<details><summary>Gates (3)</summary>',
    '',
    '#### Gates',
    '| Command | Result |',
    '| --- | --- |',
    ...gates.map(([command, result]) => `| \`${command}\` | ${result} |`),
    '</details>',
    '',
  ].join('\n')

/**
 * The marker review of a polish round of #144, as skillsaw polish-once posts it: the title with
 * the level, a short line, and the Gates table of the round record in a details block. GitHub
 * drops the marker comment from `bodyHTML`, so only `body` has it.
 */
export function harnessedRoundReview(round: number) {
  const found = ROUNDS_144[round - 1]
  if (found === undefined) throw new Error(`#144 has no round ${round}`)
  const [date, line, tests] = found
  const gates: Gate[] = [
    ['pnpm lint', 'It passed.'],
    ['pnpm typecheck', 'It passed.'],
    ['pnpm test', `${tests} passed, 0 failed.`],
  ]
  const marker = { round, report: `quality/${date}-feat-playwright-driver` }
  return {
    __typename: 'PullRequestReview' as const,
    author: { login: 'kiln[bot]' },
    state: 'COMMENTED' as const,
    submittedAt: `${date}T10:00:00Z`,
    bodyHTML: roundHtml(round, line, gates),
    body: `${roundText(round, line, gates)}\n<!-- skillsaw:polish ${JSON.stringify(marker)} -->`,
  }
}

/** What the boards give for one pull request. Each other one has one commit and no file. */
interface Board {
  commits: CommitNode[]
  files: typeof FILES_226
  /** The parts of the PR node that differ from an empty pull request. */
  fields?: () => Partial<PrNode>
}

const commitItems = (commits: CommitNode[]) =>
  commits.map(c => ({ __typename: 'PullRequestCommit' as const, commit: c }))

/** #226 has a review, two threads and a timeline with a restack. */
const fields226 = (): Partial<PrNode> => ({
  additions: 625,
  deletions: 15,
  labels: { nodes: [{ name: 'virtual', color: '0e8a16' }] },
  latestReviews: {
    nodes: [
      {
        author: { login: 'joegaudet' },
        state: 'COMMENTED',
        submittedAt: '2026-12-03T10:00:00Z',
        commit: { oid: COMMITS_226[1]!.oid },
      },
    ],
  },
  timelineItems: { totalCount: 8, nodes: timeline226() },
  reviewThreads: { totalCount: 2, nodes: threads226() },
})

/** #144 has 7 commits, the review of each of its 3 polish rounds, and 3 comments. */
const fields144 = (): Partial<PrNode> => ({
  timelineItems: {
    totalCount: 13,
    nodes: [
      ...commitItems(COMMITS_144.slice(0, 3)),
      harnessedRoundReview(1),
      ...COMMENTS_144.slice(0, 2),
      ...commitItems(COMMITS_144.slice(3, 5)),
      harnessedRoundReview(2),
      ...commitItems(COMMITS_144.slice(5)),
      harnessedRoundReview(3),
      COMMENTS_144[2]!,
    ],
  },
})

const oneCommit = (number: number, title: string) => [
  commit(`${number}0000`.slice(0, 7), title, '2026-12-04T08:00:00Z'),
]

function boardOf(number: number, title: string): Board {
  if (number === 226) return { commits: COMMITS_226, files: FILES_226, fields: fields226 }
  if (number === 144) return { commits: COMMITS_144, files: FILES_144, fields: fields144 }
  return { commits: oneCommit(number, title), files: number === 229 ? FILES_229 : [] }
}

/**
 * The nodes of the stack of a pull request, and its own node: Stack #12 of ember-lattice, Stack #5
 * of harnessed and Stack #3 of kiln (the boards), and the single insight pull request #147 of
 * harnessed.
 */
function stackOf(number: number): { nodes: ListNode[]; list: ListNode } {
  for (const nodes of [stack12Nodes(), stack5Nodes(), kilnStack3Nodes(), [insightPr147()]]) {
    const list = nodes.find(node => node.number === number)
    if (list) return { nodes, list }
  }
  throw new Error(`Stack #12, Stack #5, Stack #3 and #147 have no #${number}`)
}

/** The stack of the PR query, bottom first, or null for a pull request with no stack. */
const stackEntries = (list: ListNode, nodes: ListNode[]): PrNode['stack'] =>
  list.stack && {
    number: list.stack.number,
    size: list.stack.size,
    baseRefName: 'main',
    entries: {
      nodes: [...nodes].reverse().map((node, i) => ({
        position: i + 1,
        pullRequest: {
          number: node.number,
          title: node.title,
          state: node.state,
          isDraft: node.isDraft,
          headRefName: node.headRefName,
        },
      })),
    },
  }

const fileNodes = (rows: typeof FILES_226) =>
  rows.map(([path, status, additions, deletions]) => ({
    path,
    additions,
    deletions,
    changeType: status === 'added' ? ('ADDED' as const) : ('MODIFIED' as const),
    viewerViewedState: 'UNVIEWED' as const,
  }))

const paragraphs = (body: string) =>
  body
    .split('\n\n')
    .map(paragraph => `<p>${paragraph}</p>`)
    .join('\n')

/** The PR node of one pull request of Stack #12, Stack #5, Stack #3 or #147. */
export function prNode(number: number, fields: Partial<PrNode> = {}): PrNode {
  const { nodes, list } = stackOf(number)
  const board = boardOf(number, list.title)
  const { commits } = board
  const files = fileNodes(board.files)
  return {
    ...list,
    stack: stackEntries(list, nodes),
    bodyHTML: paragraphs(list.body),
    createdAt: '2026-12-02T15:00:00Z',
    baseRefOid: oid('base'),
    headRefOid: commits.at(-1)!.oid,
    additions: 10,
    deletions: 2,
    changedFiles: files.length,
    statusCheckRollup: {
      state: list.statusCheckRollup?.state ?? 'SUCCESS',
      contexts: { ...countsOf(contexts(number)), nodes: contexts(number) },
    },
    labels: { nodes: [] },
    assignees: { nodes: [{ login: 'joegaudet' }] },
    latestReviews: { nodes: [] },
    commits: { totalCount: commits.length, nodes: commits.map(c => ({ commit: c })) },
    timelineItems: { totalCount: 1, nodes: commitItems(commits.slice(0, 1)) },
    reviewThreads: { totalCount: 0, nodes: [] },
    files: { totalCount: files.length, nodes: files },
    ...board.fields?.(),
    ...fields,
  }
}

/** The answer of the PR query (KilnPr), from its variables. */
export function prAnswer(fields: Record<number, Partial<PrNode>> = {}, login = 'joegaudet') {
  return (variables: Record<string, unknown>): GraphQLAnswer<PrData> => {
    const number = Number(variables.number)
    return {
      data: { viewer: { login }, repository: { pullRequest: prNode(number, fields[number]) } },
      rateLimit: { cost: 2, remaining: 4980, resetAt: '2026-12-04T21:00:00Z' },
    }
  }
}

/** A log of GitHub Actions: a time stamp, then the text. The failure is in the last lines. */
export function jobLog(lines = 250): string {
  const out = range(lines - 3).map(
    i => `2026-12-04T08:3${Math.floor(i / 100)}:00.0000000Z \u001b[36mstep ${i}\u001b[0m ok`,
  )
  out.push(
    '2026-12-04T08:35:00.0000000Z FAIL packages/virtual/tests/measure.test.ts > measure > reads the size of a row',
  )
  out.push('2026-12-04T08:35:00.0000000Z AssertionError: expected 0 to be 32')
  out.push('2026-12-04T08:35:01.0000000Z ##[error]Process completed with exit code 1.')
  return `${out.join('\r\n')}\r\n`
}

/** The REST answers of #226 and #229 for FakeHost: the files, and the log of the failed job. */
export function prRest(): Array<[string, { data: unknown }]> {
  return [
    [`GET /repos/${REPO}/pulls/226/files?per_page=100&page=1`, { data: files226() }],
    [`GET /repos/${REPO}/pulls/229/files?per_page=100&page=1`, { data: files229() }],
    [`GET /repos/joegaudet/harnessed/pulls/144/files?per_page=100&page=1`, { data: files144() }],
    [`GET /repos/${REPO}/actions/jobs/${FAILED_JOB}/logs`, { data: jobLog() }],
  ]
}
