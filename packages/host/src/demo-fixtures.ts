// The recorded data of each pull request of the demo (three-pane plan TP-11): the list nodes, the
// PR answers, the files with their patches, the logs of the failed jobs and the knowledge base of
// each repo. #229, #226 and #144 keep the answers of the boards (pr-fixtures.ts). Each other pull
// request gets a description, commits, checks that agree with the list, files with patches, a
// review, threads and an issue of a plan, so no screen of the demo is empty.
import type {
  CommitNode,
  ContextNode,
  DiffEntry,
  GraphQLAnswer,
  ListNode,
  PrData,
  PrNode,
  ThreadNode,
  TimelineNode,
} from '@kiln/github'
import {
  harnessedDocs,
  kilnStack3Nodes,
  latticeDocs,
  latticeLinksV3,
  rollup,
  stack12Nodes,
  stack5Nodes,
} from './fixtures.ts'
import { harnessedLinksWithInsights, insightPr147 } from './insight-fixtures.ts'
import {
  commit,
  countsOf,
  FAILED_JOB,
  files144,
  files226,
  files229,
  job,
  jobLog,
  oid,
  prNode,
} from './pr-fixtures.ts'

type FileRow = [path: string, status: DiffEntry['status'], additions: number, deletions: number]

interface DemoPr {
  body: string
  /** [seed, headline, date]: the last commit is the head, `${number}0000`, as prNode has it. */
  commits: Array<[string, string, string]>
  files: FileRow[]
  /** The names of the jobs, and the state of each: true passed, false failed, null runs. */
  checks: Array<[string, boolean | null]>
  /** The latest review of each reviewer: [login, state, date]. */
  reviews?: Array<[string, 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED', string]>
  /** The comments of the conversation: [login, date, text]. */
  comments?: Array<[string, string, string]>
  threads?: ThreadNode[]
}

const LATTICE = 'joegaudet/ember-lattice'
const KILN = 'joegaudet/kiln'
const HARNESSED = 'joegaudet/harnessed'

const LATTICE_JOBS = ['test / unit (node 24)', 'test / unit (node 22)', 'lint', 'typecheck']
const KILN_JOBS = ['gate', 'smoke-desktop', 'package-desktop', 'site']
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
const all = (names: string[], state: boolean | null) =>
  names.map((name): [string, boolean | null] => [name, state])

/** A thread of a pull request of the demo, and its comments: [login, date, text]. */
interface DemoThread {
  id: string
  path: string
  line: number
  resolved: boolean
}

function thread(
  { id, path, line, resolved }: DemoThread,
  comments: Array<[string, string, string]>,
): ThreadNode {
  return {
    id,
    path,
    line,
    startLine: null,
    originalLine: line,
    diffSide: 'RIGHT',
    isResolved: resolved,
    isOutdated: false,
    subjectType: 'LINE',
    comments: {
      totalCount: comments.length,
      nodes: comments.map(([login, createdAt, bodyText], i) => ({
        id: `${id}_C${i + 1}`,
        author: { login },
        bodyText,
        createdAt,
      })),
    },
  }
}

/** The data of each pull request of the demo that the boards do not give, by repo and number. */
const DEMO: Record<string, DemoPr> = {
  [`${LATTICE}#231`]: {
    body: 'Part of LAT-42. A row can pin to the top or the bottom of the viewport. A pinned row keeps its place while the other rows scroll, and the measure of #229 skips it.\n\nDraft: the bottom pins need one more test.',
    commits: [
      ['231a001', 'Add the pinning state of a row', '2026-12-04T09:40:00Z'],
      ['231a002', 'Keep the pinned rows out of the measure', '2026-12-04T10:20:00Z'],
      ['2310000', 'Add row pinning to the virtualizer', '2026-12-04T10:25:00Z'],
    ],
    files: [
      ['packages/virtual/src/pinning.ts', 'added', 48, 0],
      ['packages/virtual/src/virtualizer.ts', 'modified', 22, 6],
      ['packages/virtual/src/index.ts', 'modified', 2, 0],
      ['packages/virtual/tests/pinning.test.ts', 'added', 36, 0],
    ],
    checks: all(LATTICE_JOBS, null),
    comments: [
      ['joegaudet', '2026-12-04T10:30:00Z', 'Draft until #229 is green: the pins use its measure.'],
    ],
    threads: [
      thread(
        { id: 'PRRT_231_1', path: 'packages/virtual/src/pinning.ts', line: 14, resolved: false },
        [['joegaudet', '2026-12-04T10:32:00Z', 'Note to self: a bottom pin needs the total size.']],
      ),
    ],
  },
  [`${LATTICE}#224`]: {
    body: 'Fixes LAT-41\n\nAdd the package @ember-lattice/virtual with its build, its types and an empty Virtualizer class. The next pull requests of the stack port the tests and add the measure.',
    commits: [
      ['224a001', 'Add the package files of virtual', '2026-12-02T10:00:00Z'],
      ['2240000', 'Add the virtual package', '2026-12-02T11:00:00Z'],
    ],
    files: [
      ['packages/virtual/package.json', 'added', 28, 0],
      ['packages/virtual/tsconfig.json', 'added', 9, 0],
      ['packages/virtual/src/index.ts', 'added', 3, 0],
      ['packages/virtual/src/virtualizer.ts', 'added', 31, 0],
      ['pnpm-workspace.yaml', 'modified', 1, 0],
    ],
    checks: all(LATTICE_JOBS, true),
    reviews: [['octo-reviewer', 'APPROVED', '2026-12-02T16:00:00Z']],
    comments: [['octo-reviewer', '2026-12-02T15:55:00Z', 'Small and clean. Ship it.']],
    threads: [
      thread({ id: 'PRRT_224_1', path: 'packages/virtual/package.json', line: 5, resolved: true }, [
        ['octo-reviewer', '2026-12-02T15:40:00Z', 'Does the package need sideEffects: false?'],
        ['joegaudet', '2026-12-02T15:50:00Z', 'Yes. Done in this commit.'],
      ]),
    ],
  },
  [`${KILN}#18`]: {
    body: 'Fixes KLN-104\n\nThe Plan card of the PR frame moves to the Plan tab of the inspector: the issue, the work item, the requirements, the decisions and the project. Under 600 px the link chips take its place.',
    commits: [
      ['18a0001', 'Add the Plan tab of the inspector', '2026-12-04T09:00:00Z'],
      ['18a0002', 'Show the link chips under 600 px', '2026-12-04T10:00:00Z'],
      ['1800000', 'Show the plan in the inspector', '2026-12-04T10:05:00Z'],
    ],
    files: [
      ['app/app/components/pr-frame/inspector.gts', 'added', 96, 0],
      ['app/app/components/pr-frame/index.gts', 'modified', 14, 38],
      ['app/app/styles/app.css', 'modified', 42, 12],
      ['app/tests/integration/pr-inspector-test.gts', 'added', 64, 0],
    ],
    checks: all(KILN_JOBS, null),
    comments: [['joegaudet', '2026-12-04T10:10:00Z', 'Ready for a review when the gate is green.']],
    threads: [
      thread(
        {
          id: 'PRRT_18_1',
          path: 'app/app/components/pr-frame/inspector.gts',
          line: 22,
          resolved: false,
        },
        [
          [
            'octo-reviewer',
            '2026-12-04T11:00:00Z',
            'Does the Plan tab keep its place on a refresh?',
          ],
        ],
      ),
    ],
  },
  [`${KILN}#17`]: {
    body: 'Fixes KLN-103\n\nThe stack rail and Back leave the PR frame. The sidebar tree shows the repo, the stack and the pull request, with sticky headers, and ⌘B hides the sidebar.',
    commits: [
      ['17a0001', 'Add the tree of the sidebar', '2026-12-03T09:00:00Z'],
      ['17a0002', 'Remove the stack rail and Back', '2026-12-03T11:00:00Z'],
      ['1700000', 'Move the stack rail to the sidebar', '2026-12-03T12:00:00Z'],
    ],
    files: [
      ['app/app/components/sidebar/tree.gts', 'added', 88, 0],
      ['app/app/components/pr-frame/rail.gts', 'removed', 0, 74],
      ['app/app/styles/app.css', 'modified', 36, 58],
      ['app/tests/integration/sidebar-tree-test.gts', 'added', 52, 0],
    ],
    checks: all(KILN_JOBS, true),
    reviews: [['octo-reviewer', 'APPROVED', '2026-12-03T16:00:00Z']],
    comments: [['octo-reviewer', '2026-12-03T15:30:00Z', 'The sticky headers work well.']],
    threads: [
      thread({ id: 'PRRT_17_1', path: 'app/app/styles/app.css', line: 40, resolved: true }, [
        ['octo-reviewer', '2026-12-03T15:20:00Z', 'Use the line token here, not a hex value.'],
        ['joegaudet', '2026-12-03T15:25:00Z', 'Fixed.'],
      ]),
    ],
  },
  [`${HARNESSED}#145`]: {
    body: 'Fixes HAR-63\n\nAdd the test fixtures of the Playwright driver: a page, a context and a browser for each worker. The guide gets a page on the fixtures.',
    commits: [
      ['145a001', 'Add the page and the context fixtures', '2026-12-04T12:50:00Z'],
      ['1450000', 'Add the Playwright fixtures', '2026-12-04T13:20:00Z'],
    ],
    files: [
      ['packages/playwright/src/fixtures.ts', 'added', 96, 0],
      ['packages/playwright/src/driver.ts', 'modified', 6, 4],
      ['packages/playwright/tests/fixtures.test.ts', 'added', 74, 0],
      ['docs/guide/fixtures.md', 'added', 12, 0],
    ],
    checks: all(HARNESSED_JOBS.slice(0, 4), null),
    comments: [['dokafor', '2026-12-04T13:25:00Z', 'Draft on top of #144.']],
  },
  [`${HARNESSED}#142`]: {
    body: 'Fixes HAR-61\n\nAdd the Driver interface of ADR-0011: each driver starts, finds, acts and stops in the same way. The jsdom driver implements it, and a contract test runs on each driver.',
    commits: [
      ['142a001', 'Add the Driver interface', '2026-12-03T09:00:00Z'],
      ['142a002', 'Implement the interface in the jsdom driver', '2026-12-03T11:00:00Z'],
      ['1420000', 'Run the contract test on each driver', '2026-12-03T19:00:00Z'],
    ],
    files: [
      ['packages/core/src/driver.ts', 'added', 84, 0],
      ['packages/jsdom/src/driver.ts', 'modified', 41, 63],
      ['packages/core/src/index.ts', 'modified', 3, 0],
      ['packages/core/tests/driver-contract.test.ts', 'modified', 108, 8],
    ],
    checks: HARNESSED_JOBS.map(name => [name, name !== 'e2e (webkit)']),
    reviews: [['joegaudet', 'CHANGES_REQUESTED', '2026-12-03T14:00:00Z']],
    comments: [
      ['dokafor', '2026-12-03T19:05:00Z', 'Changed the names. The webkit job fails on a timeout.'],
    ],
    threads: [
      thread({ id: 'PRRT_142_1', path: 'packages/core/src/driver.ts', line: 18, resolved: false }, [
        [
          'joegaudet',
          '2026-12-03T13:50:00Z',
          'Name the methods for what the user does: find, act.',
        ],
        ['dokafor', '2026-12-03T19:02:00Z', 'Done in the last commit.'],
      ]),
      thread({ id: 'PRRT_142_2', path: 'packages/jsdom/src/driver.ts', line: 30, resolved: true }, [
        ['joegaudet', '2026-12-03T13:55:00Z', 'This cast hides a missing case.'],
        ['dokafor', '2026-12-03T18:40:00Z', 'Removed the cast.'],
      ]),
    ],
  },
  [`${HARNESSED}#141`]: {
    body: 'Fixes HAR-60\n\nThe runner leaves the jsdom driver and gets its own module in core. The jsdom driver now only drives the page.',
    commits: [
      ['141a001', 'Move the runner to core', '2026-12-02T09:00:00Z'],
      ['141a002', 'Remove the runner from the jsdom driver', '2026-12-02T10:00:00Z'],
      ['1410000', 'Extract the runner', '2026-12-03T14:00:00Z'],
    ],
    files: [
      ['packages/core/src/runner.ts', 'added', 112, 0],
      ['packages/jsdom/src/driver.ts', 'modified', 18, 196],
      ['packages/core/src/index.ts', 'modified', 2, 0],
      ['packages/core/tests/runner.test.ts', 'modified', 32, 14],
    ],
    checks: all(HARNESSED_JOBS.slice(0, 11), true),
    reviews: [['joegaudet', 'APPROVED', '2026-12-03T14:02:00Z']],
    comments: [['joegaudet', '2026-12-03T14:01:00Z', 'Good split. Merge it first.']],
    threads: [
      thread({ id: 'PRRT_141_1', path: 'packages/core/src/runner.ts', line: 40, resolved: true }, [
        ['joegaudet', '2026-12-03T10:00:00Z', 'Does the runner stop each worker on a failure?'],
        ['dokafor', '2026-12-03T11:00:00Z', 'Yes, and runner.test.ts checks it.'],
      ]),
    ],
  },
  [`${HARNESSED}#147`]: {
    body: 'Part of HAR-60\n\nCoder insights, the group console-log-in-src: ESLint finds a console.log in src on each push, so no reviewer must find it. This adds no-console for src/ and removes the two that are there now.',
    commits: [['1470000', 'Coder insights: no console.log in src', '2026-12-04T08:00:00Z']],
    files: [
      ['eslint.config.js', 'modified', 8, 0],
      ['packages/core/src/runner.ts', 'modified', 1, 1],
      ['packages/jsdom/src/driver.ts', 'modified', 1, 1],
    ],
    checks: all(HARNESSED_JOBS.slice(0, 4), true),
    comments: [
      ['kiln[bot]', '2026-12-04T08:05:00Z', 'Kiln opened this pull request from 4 findings.'],
    ],
  },
}

/** The lines of code of a file, by its kind, for the patches of the demo. */
const POOLS: Record<string, string[]> = {
  test: [
    "import { describe, expect, it } from 'vitest'",
    '',
    "describe('the driver', () => {",
    "  it('starts one browser for each worker', async () => {",
    '    const driver = await start({ workers: 2 })',
    '    expect(driver.browsers).toHaveLength(2)',
    '    await driver.stop()',
    '  })',
    '',
    "  it('keeps the order of the steps', async () => {",
    '    const steps: string[] = []',
    "    await run([step('a', steps), step('b', steps)])",
    "    expect(steps).toEqual(['a', 'b'])",
    '  })',
    '',
    "  it('stops each worker after a failure', async () => {",
    "    const result = await run([fail('boom')])",
    '    expect(result.failed).toBe(1)',
    '    expect(result.workers.every(w => w.stopped)).toBe(true)',
    '  })',
    '})',
  ],
  ts: [
    "import type { Options, Row } from './types.ts'",
    '',
    '/** The state of one item, and the size that the last measure gave. */',
    'export interface Entry {',
    '  index: number',
    '  size: number',
    '  pinned: boolean',
    '}',
    '',
    'export function entriesOf(rows: Row[], options: Options): Entry[] {',
    '  return rows.map((row, index) => ({',
    '    index,',
    '    size: options.estimate(row),',
    '    pinned: options.pinned?.(row) ?? false,',
    '  }))',
    '}',
    '',
    'export function offsetOf(entries: Entry[], index: number): number {',
    '  let offset = 0',
    '  for (let i = 0; i < index; i++) offset += entries[i]!.size',
    '  return offset',
    '}',
  ],
  driver: [
    "import type { Driver, Locator, Step } from './types.ts'",
    '',
    '/** The driver of one browser: each method waits until the page is still. */',
    'export interface BrowserDriver extends Driver {',
    '  start(options: StartOptions): Promise<void>',
    '  find(locator: Locator): Promise<Element[]>',
    '  act(step: Step): Promise<void>',
    '  stop(): Promise<void>',
    '}',
    '',
    'export async function runSteps(driver: BrowserDriver, steps: Step[]) {',
    '  for (const step of steps) {',
    '    await driver.act(step)',
    '    await driver.settle({ timeout: step.timeout ?? DEFAULT_TIMEOUT })',
    '  }',
    '}',
    '',
    'export const DEFAULT_TIMEOUT = 5_000',
    '',
    'export function workerCount(options: StartOptions): number {',
    '  return Math.max(1, options.workers ?? availableParallelism())',
    '}',
  ],
  gts: [
    "import Component from '@glimmer/component'",
    "import { service } from '@ember/service'",
    "import { Tabs } from '@ember-joinery/ember'",
    '',
    'export default class Inspector extends Component<Signature> {',
    "  @service('stack-list') declare stackList: StackListService",
    '',
    '  get links() {',
    '    return this.stackList.linksOf(this.args.frame.pr)',
    '  }',
    '',
    '  <template>',
    "    <Tabs @value='plan' as |t|>",
    "      <t.Content @value='plan'>",
    '        <PlanCard @links={{this.links}} />',
    '      </t.Content>',
    '    </Tabs>',
    '  </template>',
    '}',
  ],
  css: [
    '.kiln-tree-head {',
    '  position: sticky;',
    '  top: 0;',
    '  padding: 6px 12px;',
    '  background: var(--kiln-surface);',
    '  border-block-end: 1px solid var(--kiln-line);',
    '}',
    '',
    '.kiln-tree-item[aria-current="page"] {',
    '  background: var(--kiln-paper);',
    '  font-weight: 600;',
    '}',
  ],
  json: [
    '{',
    '  "name": "@ember-lattice/virtual",',
    '  "version": "0.0.0",',
    '  "type": "module",',
    '  "sideEffects": false,',
    '  "exports": { ".": "./dist/index.js" },',
    '  "scripts": { "build": "tsup", "test": "vitest run" },',
    '  "devDependencies": { "tsup": "^8.3.0", "vitest": "^3.0.0" }',
    '}',
  ],
  md: [
    '# Fixtures',
    '',
    'The driver gives each test a page, a context and a browser.',
    '',
    '```ts',
    "test('opens the page', async ({ page }) => {",
    "  await page.goto('/')",
    '})',
    '```',
  ],
  yaml: ['packages:', "  - 'packages/*'", "  - 'packages/virtual'"],
  js: [
    'export default [',
    '  ...base,',
    '  {',
    "    files: ['packages/*/src/**/*.ts'],",
    "    rules: { 'no-console': 'error' },",
    '  },',
    ']',
  ],
}

function poolOf(file: string): string[] {
  if (/\.test\.|\/tests\//.test(file)) return POOLS['test']!
  if (/^packages\/(core|jsdom|playwright)\/src\//.test(file)) return POOLS['driver']!
  const extension = /\.(\w+)$/.exec(file)?.[1] ?? 'ts'
  return POOLS[extension] ?? POOLS['ts']!
}

/** `n` lines of the pool of the file, from the line `from`. */
const linesOf = (file: string, n: number, from = 0) => {
  const pool = poolOf(file)
  return Array.from({ length: n }, (_, i) => pool[(from + i) % pool.length]!)
}

/**
 * A patch of GitHub for a file: one hunk for an added or a removed file, else hunks of 3 lines of
 * context, then the removed lines, then the added lines. The counts of the file give the counts
 * of the patch.
 */
export function demoPatch(file: string, additions: number, deletions: number): string {
  if (deletions === 0 && additions > 0)
    return [`@@ -0,0 +1,${additions} @@`, ...linesOf(file, additions).map(l => `+${l}`)].join('\n')
  if (additions === 0)
    return [`@@ -1,${deletions} +0,0 @@`, ...linesOf(file, deletions).map(l => `-${l}`)].join('\n')
  const lines: string[] = []
  let left = deletions
  let right = additions
  let start = 1
  let shift = 0
  while (left > 0 || right > 0) {
    const del = Math.min(left, 8)
    const add = Math.min(right, 8)
    lines.push(`@@ -${start},${3 + del} +${start + shift},${3 + add} @@`)
    lines.push(...linesOf(file, 3, start).map(l => ` ${l}`))
    lines.push(...linesOf(file, del, start + 3).map(l => `-${l}`))
    lines.push(...linesOf(file, add, start + 7).map(l => `+${l}`))
    left -= del
    right -= add
    shift += add - del
    start += 24
  }
  return lines.join('\n')
}

const keyOf = (node: ListNode) => `${node.repository.nameWithOwner}#${node.number}`
const sum = (files: FileRow[], i: 2 | 3) => files.reduce((total, row) => total + row[i], 0)

/**
 * The pull requests of the demo, in the order of the sidebar: Stack #12 of ember-lattice, Stack #3
 * of kiln, Stack #5 of harnessed and #147. Each has its description and the counts of its files.
 */
export function demoListNodes(): ListNode[] {
  const lines: Record<string, [number, number]> = { [`${LATTICE}#226`]: [625, 15] }
  return [...stack12Nodes(), ...kilnStack3Nodes(), ...stack5Nodes(), insightPr147()].map(node => {
    const data = DEMO[keyOf(node)]
    const [additions, deletions] = data
      ? [sum(data.files, 2), sum(data.files, 3)]
      : (lines[keyOf(node)] ?? [node.additions, node.deletions])
    const checks = data?.checks
    return {
      ...node,
      body: data?.body ?? node.body,
      additions,
      deletions,
      ...(checks
        ? {
            statusCheckRollup: rollup(
              checks.some(([, s]) => s === false)
                ? 'FAILURE'
                : checks.some(([, s]) => s === null)
                  ? 'PENDING'
                  : 'SUCCESS',
              checks.length,
              checks.filter(([, s]) => s === false).length,
            ),
          }
        : {}),
    }
  })
}

const paragraphs = (body: string) =>
  body
    .split('\n\n')
    .map(paragraph => `<p>${paragraph}</p>`)
    .join('\n')

/** The job of a check: true passed, false failed with an annotation, null runs. */
function contextOf(repo: string, id: number, [name, state]: DemoPr['checks'][number]): ContextNode {
  if (state === null) return job(id, name, null, [], repo)
  return state
    ? job(id, name, 'SUCCESS', [], repo)
    : job(id, name, 'FAILURE', [failure(repo, name)], repo)
}

/** The commits, the reviews and the comments of a pull request, in the order of their dates. */
function timelineOf(data: DemoPr, commits: CommitNode[]): TimelineNode[] {
  const comments: TimelineNode[] = (data.comments ?? []).map(([author, createdAt, text]) => ({
    __typename: 'IssueComment',
    author: { login: author },
    createdAt,
    bodyHTML: `<p>${text}</p>`,
  }))
  const reviews: TimelineNode[] = (data.reviews ?? []).map(([author, state, submittedAt]) => ({
    __typename: 'PullRequestReview',
    author: { login: author },
    state,
    submittedAt,
    bodyHTML: '',
    body: '',
  }))
  return [
    ...commits.map(c => ({ __typename: 'PullRequestCommit' as const, commit: c })),
    ...reviews,
    ...comments,
  ].sort((a, b) => timeOf(a).localeCompare(timeOf(b)))
}

/** The PR node of a pull request of the demo. */
export function demoPrNode(repo: string, number: number): PrNode {
  const data = DEMO[`${repo}#${number}`]
  const list = demoListNodes().find(node => keyOf(node) === `${repo}#${number}`)!
  // The boards give #229, #226 and #144: only the counts of the lines come from their files.
  if (data === undefined)
    return prNode(number, { additions: list.additions, deletions: list.deletions })
  const login = list.author?.login ?? 'joegaudet'
  const commits: CommitNode[] = data.commits.map(([seed, headline, at]) =>
    commit(seed, headline, at, login),
  )
  const contexts = data.checks.map((check, i) => contextOf(repo, number * 100 + i, check))
  const timeline = timelineOf(data, commits)
  const threads = data.threads ?? []
  return prNode(number, {
    body: list.body,
    bodyHTML: paragraphs(list.body),
    additions: list.additions,
    deletions: list.deletions,
    changedFiles: data.files.length,
    statusCheckRollup: {
      state: list.statusCheckRollup!.state,
      contexts: { ...countsOf(contexts), nodes: contexts },
    },
    latestReviews: {
      nodes: (data.reviews ?? []).map(([author, state, submittedAt]) => ({
        author: { login: author },
        state,
        submittedAt,
        commit: { oid: commits.at(-1)!.oid },
      })),
    },
    commits: { totalCount: commits.length, nodes: commits.map(c => ({ commit: c })) },
    headRefOid: commits.at(-1)!.oid,
    timelineItems: { totalCount: timeline.length, nodes: timeline },
    reviewThreads: { totalCount: threads.length, nodes: threads },
    files: {
      totalCount: data.files.length,
      nodes: data.files.map(([path, status, additions, deletions]) => ({
        path,
        additions,
        deletions,
        changeType: status === 'added' ? 'ADDED' : status === 'removed' ? 'DELETED' : 'MODIFIED',
        viewerViewedState: 'UNVIEWED' as const,
      })),
    },
  })
}

function timeOf(item: TimelineNode): string {
  if (item.__typename === 'PullRequestCommit') return item.commit.committedDate
  if (item.__typename === 'PullRequestReview') return item.submittedAt ?? ''
  return 'createdAt' in item ? item.createdAt : ''
}

/** The annotation of a failed job: the webkit job of #142 times out on a click. */
function failure(repo: string, name: string) {
  return {
    path: 'packages/core/tests/driver-contract.test.ts',
    annotationLevel: 'FAILURE' as const,
    title: `${name} > the contract > acts on a button`,
    message: `${repo}: Timeout 5000 ms: the button did not get the click`,
    location: { start: { line: 64 }, end: { line: 64 } },
  }
}

/** The answer of the PR query (KilnPr) of the demo, from its variables. */
export function demoPrAnswer(login = 'joegaudet') {
  return (variables: Record<string, unknown>): GraphQLAnswer<PrData> => {
    const repo = `${String(variables['owner'])}/${String(variables['name'])}`
    return {
      data: {
        viewer: { login },
        repository: { pullRequest: demoPrNode(repo, Number(variables['number'])) },
      },
      rateLimit: { cost: 2, remaining: 4980, resetAt: '2026-12-04T21:00:00Z' },
    }
  }
}

/** The log of the failed job of #142: the steps, then the timeout. */
function webkitLog(): string {
  const out = Array.from(
    { length: 120 },
    (_, i) =>
      `2026-12-03T19:1${Math.floor(i / 60)}:00.0000000Z \u001b[36mstep ${i + 1}\u001b[0m ok`,
  )
  out.push(
    '2026-12-03T19:14:00.0000000Z FAIL packages/core/tests/driver-contract.test.ts > the contract > acts on a button',
    '2026-12-03T19:14:00.0000000Z Timeout 5000 ms: the button did not get the click',
    '2026-12-03T19:14:01.0000000Z ##[error]Process completed with exit code 1.',
  )
  return `${out.join('\r\n')}\r\n`
}

/** The REST answers of the demo: the files of each pull request, and the log of each failed job. */
export function demoPrRest(): Array<[string, { data: unknown }]> {
  const out: Array<[string, { data: unknown }]> = []
  for (const node of demoListNodes()) {
    const repo = node.repository.nameWithOwner
    const path = `GET /repos/${repo}/pulls/${node.number}/files?per_page=100&page=1`
    const data = DEMO[keyOf(node)]
    if (data === undefined) {
      const recorded = { 226: files226, 229: files229, 144: files144 }[node.number]
      if (recorded) out.push([path, { data: recorded() }])
      if (node.number === 229)
        out.push([`GET /repos/${repo}/actions/jobs/${FAILED_JOB}/logs`, { data: jobLog() }])
      continue
    }
    const head = data.commits.at(-1)![0]
    out.push([
      path,
      {
        data: data.files.map(([filename, status, additions, deletions]) => ({
          filename,
          status,
          additions,
          deletions,
          patch: demoPatch(filename, additions, deletions),
          blob_url: `https://github.com/${repo}/blob/${oid(head)}/${filename}`,
        })),
      },
    ])
    data.checks.forEach(([, state], i) => {
      if (state === false)
        out.push([
          `GET /repos/${repo}/actions/jobs/${node.number * 100 + i}/logs`,
          { data: webkitLog() },
        ])
    })
  }
  return out
}

const KILN_PRD = 'prd/2026-12-08-kiln-three-pane'

/**
 * links.json of joegaudet/kiln: the three-pane plan of docs/links.json, with the issues of the
 * team KLN. KLN-103 is WI-3 (TP-2, the sidebar) and KLN-104 is WI-4 (TP-3, the PR frame).
 */
export function kilnLinks() {
  const item = (title: string, reqs: string[], decisions: string[], issue: string) => ({
    title,
    issue: `https://ember-workbench.dev/kiln/app/#/issues/${issue}`,
    reqs,
    decisions,
    adrs: [],
    depends: [],
    // The cards of the three-pane plan have no estimate, as in docs/links.json of kiln.
    min: null,
    median: 0,
    max: null,
    team: 'KLN',
    state: 'review',
  })
  return {
    version: 3,
    tracker: {
      kind: 'kiln',
      space: 'KLN',
      issueUrl: 'https://ember-workbench.dev/kiln/app/#/issues/{id}',
    },
    issues: { 'KLN-103': [`${KILN_PRD}#WI-3`], 'KLN-104': [`${KILN_PRD}#WI-4`] },
    items: {
      [`${KILN_PRD}#WI-3`]: item(
        'TP-2: The sidebar',
        ['FR-2'],
        ['DEC-1', 'DEC-3', 'DEC-4', 'DEC-5'],
        'KLN-103',
      ),
      [`${KILN_PRD}#WI-4`]: item('TP-3: The PR frame in the panes', ['FR-3'], ['DEC-5'], 'KLN-104'),
    },
    pages: {
      [KILN_PRD]: {
        title: 'Kiln three-pane workspace and white label',
        kind: 'prd',
        path: `docs/${KILN_PRD}/index.html`,
        onePager: null,
        tracker: {
          kind: 'project',
          url: 'https://ember-workbench.dev/kiln/app/#/issues/planning',
          name: 'Three-pane workspace',
        },
      },
    },
  }
}

/** The knowledge base of each repo of the demo, by path. */
export function demoDocs(): Record<string, Record<string, string>> {
  return {
    [LATTICE]: latticeDocs(latticeLinksV3()),
    [HARNESSED]: {
      ...harnessedDocs(),
      'docs/links.json': JSON.stringify(harnessedLinksWithInsights()),
    },
    [KILN]: {
      '.skillsaw/config.json': JSON.stringify({
        tracker: { pagesUrl: 'https://ember-workbench.dev/kiln/docs/' },
      }),
      'docs/links.json': JSON.stringify(kilnLinks()),
      'docs/tree.json': JSON.stringify({ title: 'Kiln knowledge base' }),
    },
  }
}
