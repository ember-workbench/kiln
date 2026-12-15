// Recorded GitHub answers for the tests and the stories: the list query, the restack query and
// the links query.
// The shapes follow the queries of @kiln/github, which tests/queries.test.ts checks against the
// GitHub schema (FW-1). Each builder gives a full node, and a test changes only its fields.
import type { GraphQLAnswer, ListData, ListNode } from '@kiln/github'

let nextId = 1

type Rollup = NonNullable<ListNode['statusCheckRollup']>

/**
 * The check rollup of a head with `runs` check runs, of which `failing` failed, and no commit
 * status. A running rollup has its runs in progress.
 */
export function rollup(state: Rollup['state'], runs = 4, failing = 0): Rollup {
  const done = state === 'PENDING' ? 'IN_PROGRESS' : 'SUCCESS'
  const byState = [
    { state: done, count: runs - failing },
    { state: 'FAILURE', count: failing },
  ].filter(entry => entry.count > 0)
  return {
    state,
    contexts: {
      checkRunCount: runs,
      checkRunCountsByState: byState,
      statusContextCount: 0,
      statusContextCountsByState: [],
    },
  }
}

/** An open, green pull request of joegaudet/ember-lattice, with the fields that a test changes. */
export function listNode(fields: Partial<ListNode> & { number: number }): ListNode {
  const repo = fields.repository?.nameWithOwner ?? 'joegaudet/ember-lattice'
  return {
    id: `PR_kwDO${nextId++}`,
    title: `Change ${fields.number}`,
    body: '',
    url: `https://github.com/${repo}/pull/${fields.number}`,
    isDraft: false,
    state: 'OPEN',
    updatedAt: '2026-12-04T10:00:00Z',
    author: { login: 'joegaudet' },
    repository: { nameWithOwner: repo },
    baseRefName: 'main',
    baseRefOid: '3e9f0c2'.padEnd(40, '0'),
    headRefName: `branch-${fields.number}`,
    headRefOid: `${fields.number}`.padStart(40, '0'),
    isCrossRepository: false,
    additions: 10,
    deletions: 2,
    reviewDecision: 'APPROVED',
    viewerLatestReview: null,
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'CLEAN',
    stack: null,
    stackEntry: null,
    statusCheckRollup: rollup('SUCCESS'),
    ...fields,
  }
}

/**
 * Stack #12 of FR-5 and of the mock-up: #224, #226, #229 and #231 at the positions 1 to 4. #224
 * is green, #226 is behind its base, #229 waits for a review and fails a check, and #231 is a
 * draft with running checks. The search gives the newest first. The descriptions name the issues
 * of FR-7: LAT-41 and LAT-42 are in the Lattice plan, and #231 names no issue.
 */
export function stack12Nodes(): ListNode[] {
  const stack = { number: 12, size: 4, baseRefName: 'main' }
  const rows: Array<[number, string, string, Partial<ListNode>]> = [
    [224, 'Add the virtual package', 'virtual/package', { body: 'Fixes LAT-41' }],
    [
      226,
      'Port the virtualizer test file',
      'virtual/port-tests',
      { body: 'Port the test file of the virtualizer first.\n\nFixes LAT-42' },
    ],
    [
      229,
      'Measure rows with ResizeObserver',
      'virtual/measure',
      {
        body: 'Part of LAT-42. The virtualizer measures each row with one ResizeObserver, so a row that grows after a font loads gets its real height.',
        reviewDecision: 'REVIEW_REQUIRED',
        statusCheckRollup: rollup('FAILURE', 4, 1),
        mergeStateStatus: 'BLOCKED',
      },
    ],
    [
      231,
      'Add row pinning to the virtualizer',
      'virtual/pinning',
      {
        isDraft: true,
        reviewDecision: 'REVIEW_REQUIRED',
        statusCheckRollup: rollup('PENDING'),
        mergeStateStatus: 'DRAFT',
      },
    ],
  ]
  return rows
    .map(([number, title, head, fields], i) =>
      listNode({
        number,
        title,
        headRefName: head,
        baseRefName: i === 0 ? 'main' : rows[i - 1]![2],
        stack,
        stackEntry: { position: i + 1 },
        ...fields,
      }),
    )
    .reverse()
}

/**
 * Stack #3 of joegaudet/kiln, as the boards of the three-pane plan draw it in the sidebar: #17
 * is green, and #18, the top, runs its checks.
 */
export function kilnStack3Nodes(): ListNode[] {
  const stack = { number: 3, size: 2, baseRefName: 'main' }
  const repository = { nameWithOwner: 'joegaudet/kiln' }
  const rows: Array<[number, string, string, Partial<ListNode>]> = [
    [17, 'Move the stack rail to the sidebar', 'three-pane/sidebar', {}],
    [
      18,
      'Show the plan in the inspector',
      'three-pane/inspector',
      { reviewDecision: 'REVIEW_REQUIRED', statusCheckRollup: rollup('PENDING') },
    ],
  ]
  return rows
    .map(([number, title, head, fields], i) =>
      listNode({
        number,
        title,
        repository,
        headRefName: head,
        baseRefName: i === 0 ? 'main' : rows[i - 1]![2],
        stack,
        stackEntry: { position: i + 1 },
        ...fields,
      }),
    )
    .reverse()
}

/**
 * Stack #5 of joegaudet/harnessed, the data set of the design canvas: #141 to #145 of the plan
 * "Playwright driver" of the team HAR, top first. #141 is approved and green, #142 has a failing
 * check and waits for a new review after a change request, #144 waits for a review, and #145 is a
 * draft. There is no #143. The lines, the checks and the times are those of the board Main, at
 * START of the stories (2026-12-04 14:02 UTC): #145 is 40 min old, #141 is 1 d old.
 */
export function stack5Nodes(): ListNode[] {
  const stack = { number: 5, size: 4, baseRefName: 'main' }
  const repository = { nameWithOwner: 'joegaudet/harnessed' }
  const author = { login: 'dokafor' }
  const rows: Array<[number, string, string, Partial<ListNode>]> = [
    [
      141,
      'Extract the runner',
      'feat/extract-runner',
      {
        body: 'Fixes HAR-60',
        additions: 164,
        deletions: 210,
        // Board Main: "You approved · 1 d ago".
        viewerLatestReview: { state: 'APPROVED' },
        statusCheckRollup: rollup('SUCCESS', 11),
        updatedAt: '2026-12-03T14:02:00Z',
      },
    ],
    [
      142,
      'Add the driver interface',
      'feat/driver-interface',
      {
        body: 'Fixes HAR-61',
        additions: 236,
        deletions: 71,
        reviewDecision: 'CHANGES_REQUESTED',
        statusCheckRollup: rollup('FAILURE', 12, 1),
        updatedAt: '2026-12-03T19:02:00Z',
        mergeStateStatus: 'BLOCKED',
      },
    ],
    [
      144,
      'Add the Playwright driver',
      'feat/playwright-driver',
      {
        body: 'Fixes HAR-62',
        additions: 412,
        deletions: 38,
        reviewDecision: 'REVIEW_REQUIRED',
        statusCheckRollup: rollup('SUCCESS', 12),
        mergeStateStatus: 'BLOCKED',
        updatedAt: '2026-12-04T12:02:00Z',
      },
    ],
    [
      145,
      'Add the Playwright fixtures',
      'feat/playwright-fixtures',
      {
        body: 'Fixes HAR-63',
        additions: 188,
        deletions: 4,
        isDraft: true,
        updatedAt: '2026-12-04T13:22:00Z',
        reviewDecision: 'REVIEW_REQUIRED',
        statusCheckRollup: rollup('PENDING'),
        mergeStateStatus: 'DRAFT',
      },
    ],
  ]
  return rows
    .map(([number, title, head, fields], i) =>
      listNode({
        number,
        title,
        repository,
        author,
        headRefName: head,
        baseRefName: i === 0 ? 'main' : rows[i - 1]![2],
        stack,
        stackEntry: { position: i + 1 },
        ...fields,
      }),
    )
    .reverse()
}

/** The answer of the list query (KilnList) for these nodes. */
export function listAnswer(
  nodes: ListNode[],
  options: {
    login?: string
    hasNextPage?: boolean
    remaining?: number
    reviews?: number
    inbox?: number
  } = {},
): GraphQLAnswer<ListData> {
  return {
    data: {
      viewer: { login: options.login ?? 'joegaudet' },
      reviews: { issueCount: options.reviews ?? 0 },
      inbox: { issueCount: options.inbox ?? 0 },
      search: {
        issueCount: nodes.length,
        pageInfo: { hasNextPage: options.hasNextPage ?? false, endCursor: null },
        nodes,
      },
    },
    rateLimit: { cost: 1, remaining: options.remaining ?? 4990, resetAt: '2026-12-04T21:00:00Z' },
  }
}

/**
 * The answer of the restack query (KilnRestack), from its variables: `behindBy` gives the commits
 * behind for a head branch, and each other head is up to date.
 */
export function restackAnswer(behindBy: Record<string, number> = {}) {
  return (variables: Record<string, unknown>): GraphQLAnswer<unknown> => {
    const data: Record<string, unknown> = {}
    for (const [name, head] of Object.entries(variables)) {
      const index = /^h(\d+)$/.exec(name)?.[1]
      if (index === undefined) continue
      data[`p${index}`] = { ref: { compare: { behindBy: behindBy[String(head)] ?? 0 } } }
    }
    return {
      data,
      rateLimit: { cost: 1, remaining: 4989, resetAt: '2026-12-04T21:00:00Z' },
    }
  }
}

const PRD = 'prd/2026-12-01-lattice-plan'
const ONE_PAGER = 'one-pager/2026-11-30-lattice'
const ADR = 'adr/0003-port-tests-first'

/**
 * links.json of joegaudet/ember-lattice, as skillsaw tree build writes it (version 1): LAT-41 and
 * LAT-42 are WI-7 and WI-8 of the Lattice plan, and DEC-2 of WI-8 has ADR-0003. The insights
 * are the 4 groups of FR-10 of the ladders and insights PRD: open, measured, listed, dismissed.
 */
export function latticeLinks() {
  return {
    version: 1,
    tracker: { kind: 'linear', space: 'LAT', issueUrl: 'https://linear.app/workbench/issue/{id}' },
    issues: { 'LAT-41': [`${PRD}#WI-7`], 'LAT-42': [`${PRD}#WI-8`] },
    items: {
      [`${PRD}#WI-7`]: {
        title: 'Add the virtual package',
        issue: 'https://linear.app/workbench/issue/LAT-41/add-the-virtual-package',
        reqs: ['FR-1'],
        decisions: [],
        adrs: [],
        depends: [],
      },
      [`${PRD}#WI-8`]: {
        title: 'Port the virtualizer tests',
        issue: 'https://linear.app/workbench/issue/LAT-42/port-the-tests',
        reqs: ['FR-3', 'NFR-1'],
        decisions: ['DEC-2'],
        adrs: [ADR],
        depends: ['WI-7'],
      },
    },
    pages: {
      [PRD]: {
        title: 'Lattice plan',
        kind: 'prd',
        path: 'docs/prd/2026-12-01-lattice-plan/index.html',
        onePager: ONE_PAGER,
        tracker: null,
      },
      [ONE_PAGER]: {
        title: 'Lattice',
        kind: 'one-pager',
        path: 'docs/one-pagers/2026-11-30-lattice/index.html',
        onePager: null,
        tracker: {
          kind: 'project',
          url: 'https://linear.app/workbench/project/lattice',
          name: 'Lattice',
        },
      },
      [ADR]: {
        title: 'Port the tests first',
        kind: 'adr',
        path: 'docs/adr/0003-port-tests-first/index.html',
        onePager: null,
        tracker: null,
      },
    },
    insights: {
      'console-log-in-src': {
        title: 'A console.log stays in src',
        kind: 'check',
        state: 'open',
        pr: 'https://github.com/joegaudet/ember-lattice/pull/241',
        evidence: [212, 219, 223, 230],
      },
      'dialog-focus-return': {
        title: 'A dialog does not return the focus',
        kind: 'review-guide',
        state: 'measured',
        pr: 'https://github.com/joegaudet/ember-lattice/pull/210',
        evidence: [188, 195, 201, 226],
        recurrence: { before: [3, 10], after: [1, 10] },
      },
      'raw-colors-in-css': {
        title: 'A raw color in the CSS',
        kind: 'check',
        state: 'listed',
        evidence: [205, 214, 221],
      },
      'skipped-a11y-audit': {
        title: 'A test skips the a11y audit',
        kind: 'rule',
        state: 'dismissed',
        evidence: [190, 207, 218],
      },
    },
  }
}

const TEMPLATE = 'prd/2026-12-04-template-configuration'
const ADR_TEMPLATE = 'adr/0028-template-is-the-configuration'
const ADR_ANCHORS = 'adr/0029-cell-blocks-render-into-anchors'

/** One work item of the version 2: the item of version 1 with its estimates, team and state. */
function itemV2(
  title: string,
  [min, median, max]: [number | null, number, number | null],
  team: string,
  state: string | null,
  links: { depends?: string[]; reqs?: string[]; decisions?: string[]; adrs?: string[] } = {},
  issue: string | null = null,
) {
  return {
    title,
    issue,
    reqs: links.reqs ?? [],
    decisions: links.decisions ?? [],
    adrs: links.adrs ?? [],
    depends: links.depends ?? [],
    min,
    median,
    max,
    team,
    state,
  }
}

/**
 * links.json of joegaudet/ember-lattice in version 2 (Kiln Tracker FR-7): the items of
 * `latticeLinks()`, and the work items of the Lattice plan "The template is the configuration".
 * Their titles, medians, teams, requirements and blockers are the cards of
 * docs/prd/2026-12-04-template-configuration as skillsaw tree build writes them. The cards have
 * no range and no state, so the minimum, the maximum and the state of each item are samples for
 * the stories and the demo.
 */
export function latticeLinksV2() {
  const v1 = latticeLinks()
  const plan = `${PRD}#`
  const template = `${TEMPLATE}#`
  return {
    ...v1,
    version: 2,
    items: {
      [`${plan}WI-7`]: itemV2(
        'Add the virtual package',
        [null, 5, null],
        'Lattice',
        'done',
        { reqs: ['FR-1'] },
        'https://linear.app/workbench/issue/LAT-41/add-the-virtual-package',
      ),
      [`${plan}WI-8`]: itemV2(
        'Port the virtualizer tests',
        [null, 8, null],
        'Lattice',
        'review',
        { depends: ['WI-7'], reqs: ['FR-3', 'NFR-1'], decisions: ['DEC-2'], adrs: [ADR] },
        'https://linear.app/workbench/issue/LAT-42/port-the-tests',
      ),
      [`${template}WI-1`]: itemV2('Column registry and g.Column', [3, 5, 8], 'Render', 'done', {
        reqs: ['FR-1', 'FR-3', 'NFR-1'],
        decisions: ['DEC-1', 'DEC-6', 'DEC-2'],
        adrs: [ADR_TEMPLATE],
      }),
      [`${template}WI-2`]: itemV2(
        'Column args, the equivalence suite and Glint types',
        [3, 5, 8],
        'Render',
        'done',
        { depends: ['WI-1'], reqs: ['FR-6', 'NFR-4'], decisions: ['DEC-1'], adrs: [ADR_TEMPLATE] },
      ),
      [`${template}WI-3`]: itemV2('Cell and header blocks', [5, 8, 13], 'Render', 'done', {
        depends: ['WI-1'],
        reqs: ['FR-2', 'NFR-2', 'NFR-5'],
        decisions: ['DEC-6', 'DEC-3'],
        adrs: [ADR_ANCHORS],
      }),
      [`${template}WI-4`]: itemV2(
        'Engine options and features as grid args',
        [2, 3, 5],
        'Render',
        'review',
        { depends: ['WI-1'], reqs: ['FR-5', 'NFR-3'], decisions: ['DEC-4'] },
      ),
      [`${template}WI-5`]: itemV2(
        'Column groups and built-in columns',
        [2, 3, 8],
        'Render',
        'started',
        { depends: ['WI-2'], reqs: ['FR-4', 'FR-7'] },
      ),
      [`${template}WI-6`]: itemV2(
        'Column args of editing, ui, column types and charts',
        [3, 5, 13],
        'Editing and UI',
        'started',
        { depends: ['WI-2', 'WI-3'], reqs: ['FR-8'] },
      ),
      [`${template}WI-7`]: itemV2(
        'Grid API for the chrome, the state host and the server row model',
        [3, 5, 8],
        'Data and UI',
        'todo',
        {
          depends: ['WI-4'],
          reqs: ['FR-9', 'FR-6'],
          decisions: ['DEC-1', 'DEC-5'],
          adrs: [ADR_TEMPLATE],
        },
      ),
      [`${template}WI-8`]: itemV2('Board lanes in the template', [2, 3, 5], 'Render', 'review', {
        reqs: ['FR-10'],
      }),
      [`${template}WI-9`]: itemV2('Chart series in the template', [1, 2, 5], 'UI', 'todo', {
        depends: ['WI-7'],
        reqs: ['FR-11'],
      }),
      [`${template}WI-10`]: itemV2(
        'Test fixtures in the template form',
        [5, 8, 13],
        'Render',
        'todo',
        {
          depends: ['WI-5', 'WI-6', 'WI-7'],
          reqs: ['NFR-1', 'NFR-5', 'FR-6'],
          decisions: ['DEC-1', 'DEC-2', 'DEC-3'],
          adrs: [ADR_TEMPLATE, ADR_ANCHORS],
        },
      ),
      [`${template}WI-11`]: itemV2(
        'Guide, site, llms.txt, READMEs and stories',
        [5, 8, 21],
        'Docs',
        'todo',
        { depends: ['WI-8', 'WI-9', 'WI-10'], reqs: ['FR-13'] },
      ),
    },
    pages: {
      ...v1.pages,
      [TEMPLATE]: {
        title: 'The template is the configuration',
        kind: 'prd',
        path: 'docs/prd/2026-12-04-template-configuration/index.html',
        onePager: null,
        tracker: null,
      },
    },
  }
}

/** A work item of links.json version 2. */
export type LinksItemV2 = ReturnType<typeof itemV2>

/**
 * `latticeLinksV2()` with changes to work items of the template plan, by ID. For example
 * `{ 'WI-9': { min: null, median: 0, max: null } }` takes the estimate of WI-9 away.
 */
export function latticeLinksV2With(changes: Readonly<Record<string, Partial<LinksItemV2>>>) {
  const links = latticeLinksV2()
  const items: Record<string, LinksItemV2> = links.items
  for (const [id, change] of Object.entries(changes)) {
    const item = items[`${TEMPLATE}#${id}`]
    if (item === undefined) throw new Error(`The template plan has no ${id}`)
    items[`${TEMPLATE}#${id}`] = { ...item, ...change }
  }
  return links
}

/** tree.json of the same knowledge base: only the plan has a claude.ai link. */
export function latticeTree() {
  return {
    title: 'Lattice knowledge base',
    published: { [PRD]: { url: 'https://claude.ai/artifact/LatticePlan', hash: 'abc' } },
  }
}

/** The files of the knowledge base of joegaudet/ember-lattice, by path. */
export function latticeDocs(links: object = latticeLinks()): Record<string, string> {
  return {
    '.skillsaw/config.json': JSON.stringify({
      tracker: { pagesUrl: 'https://ember-workbench.dev/ember-lattice/' },
    }),
    'docs/links.json': JSON.stringify(links),
    'docs/tree.json': JSON.stringify(latticeTree()),
  }
}

const HAR_PRD = 'prd/2026-12-01-playwright-driver'
const HAR_ADR = 'adr/0011-drivers-implement-one-interface'

/**
 * links.json of joegaudet/harnessed (version 2), the data set of the design canvas: HAR-60 to
 * HAR-64 are WI-1 to WI-5 of the plan "Playwright driver" of the team HAR, with the estimates and
 * the states of the design spec. WI-2 and WI-3 have ADR-0011, and WI-1 and WI-2 have DEC-2.
 */
export function harnessedLinks() {
  const item = (
    n: number,
    title: string,
    estimate: [number, number, number],
    state: string | null,
    reqs: string[],
    links: { adrs?: string[]; decisions?: string[] } = {},
  ) => ({
    ...itemV2(
      title,
      estimate,
      'HAR',
      state,
      { reqs, adrs: links.adrs ?? [], decisions: links.decisions ?? [] },
      `https://linear.app/workbench/issue/HAR-${59 + n}`,
    ),
    depends: n === 1 ? [] : [`WI-${n === 5 ? 3 : n - 1}`],
  })
  return {
    version: 2,
    tracker: { kind: 'linear', space: 'HAR', issueUrl: 'https://linear.app/workbench/issue/{id}' },
    issues: Object.fromEntries([1, 2, 3, 4, 5].map(n => [`HAR-${59 + n}`, [`${HAR_PRD}#WI-${n}`]])),
    items: {
      [`${HAR_PRD}#WI-1`]: item(1, 'The runner, on its own', [2, 3, 5], 'done', ['FR-1', 'NFR-1'], {
        decisions: ['DEC-2'],
      }),
      [`${HAR_PRD}#WI-2`]: item(2, 'The driver interface', [3, 5, 8], 'review', ['FR-2', 'FR-5'], {
        adrs: [HAR_ADR],
        decisions: ['DEC-2'],
      }),
      [`${HAR_PRD}#WI-3`]: item(
        3,
        'The Playwright driver',
        [3, 5, 13],
        'review',
        ['FR-3', 'FR-4', 'FR-6', 'NFR-2'],
        { adrs: [HAR_ADR] },
      ),
      [`${HAR_PRD}#WI-4`]: item(4, 'The fixtures', [2, 3, 8], 'started', ['FR-7', 'NFR-3']),
      [`${HAR_PRD}#WI-5`]: item(5, 'The guide of the driver', [1, 2, 5], null, ['FR-8', 'FR-9']),
    },
    pages: {
      [HAR_PRD]: {
        title: 'Playwright driver',
        kind: 'prd',
        path: 'docs/prd/2026-12-01-playwright-driver/index.html',
        onePager: null,
        tracker: { kind: 'epic', url: 'https://linear.app/workbench/issue/HAR-58' },
      },
      [HAR_ADR]: {
        title: 'Drivers implement one interface',
        kind: 'adr',
        path: 'docs/adr/0011-drivers-implement-one-interface/index.html',
        onePager: null,
        tracker: null,
      },
    },
  }
}

/** The files of the knowledge base of joegaudet/harnessed, by path. */
export function harnessedDocs(): Record<string, string> {
  return {
    '.skillsaw/config.json': JSON.stringify({
      tracker: { pagesUrl: 'https://joegaudet.com/harnessed/' },
    }),
    'docs/links.json': JSON.stringify(harnessedLinks()),
    'docs/tree.json': JSON.stringify({ title: 'Harnessed knowledge base' }),
  }
}

/**
 * The answer of the links query (KilnLinks), from its variables: the files of each repo by path.
 * A repo that is not in `repos` has no file. ember-lattice has the Lattice knowledge base unless
 * `repos` gives it other files.
 */
export function linksAnswer(repos: Record<string, Record<string, string>> = {}) {
  const files: Record<string, Record<string, string>> = {
    'joegaudet/ember-lattice': latticeDocs(),
    ...repos,
  }
  return (variables: Record<string, unknown>): GraphQLAnswer<unknown> => {
    const data: Record<string, unknown> = {}
    const blob = (repo: string, expression: unknown) => {
      const text = files[repo]?.[String(expression).replace(/^HEAD:/, '')]
      return text === undefined ? null : { text, isTruncated: false }
    }
    for (const name of Object.keys(variables)) {
      const index = /^o(\d+)$/.exec(name)?.[1]
      if (index === undefined) continue
      const repo = `${String(variables[`o${index}`])}/${String(variables[`n${index}`])}`
      data[`r${index}`] = {
        config: blob(repo, variables[`c${index}`]),
        links: blob(repo, variables[`l${index}`]),
        tree: blob(repo, variables[`t${index}`]),
      }
    }
    return { data, rateLimit: { cost: 1, remaining: 4988, resetAt: '2026-12-04T21:00:00Z' } }
  }
}

/**
 * The answer of the insight states query (FR-23): the live state of each pull request, by number.
 * A number with no state gives null, as GitHub does for a pull request that is not there.
 */
export function insightStatesAnswer(states: Record<number, 'OPEN' | 'CLOSED' | 'MERGED'>) {
  return (variables: Record<string, unknown>): GraphQLAnswer<unknown> => {
    const repository: Record<string, unknown> = {}
    for (const [name, number] of Object.entries(variables))
      if (/^p\d+$/.test(name)) {
        const state = states[Number(number)]
        repository[name] = state ? { state } : null
      }
    return {
      data: { repository },
      rateLimit: { cost: 1, remaining: 4987, resetAt: '2026-12-04T21:00:00Z' },
    }
  }
}

/**
 * The PRD page of the Lattice plan, in the markup of skillsaw prd build: a card `article.req` for
 * each requirement, a card `article.work` for each work item (FR-18 of the ladders and insights
 * PRD) and a card `article.decision` for each decision (FR-19). The script shows that Kiln reads only the text of the page.
 */
export function latticePlanPage(): string {
  const req = (id: string, title: string, text: string) =>
    `  <article class="req" id="${id}">\n    <h3><span class="req-id">${id}</span>${title}</h3>\n    <p>${text}</p>\n    <ul class="ac"><li><b>Given</b> a grid</li></ul>\n  </article>`
  const work = (id: string, reqs: string, title: string) =>
    `  <article class="work" id="${id}" data-depends="" data-reqs="${reqs}" data-estimate="3" data-team="Lattice" data-issue="">\n    <h3><span class="work-id">${id}</span>${title}</h3>\n    <p>The work of ${id}.</p>\n  </article>`
  return [
    '<!doctype html><html><head><title>Lattice plan</title><script>window.ran = true</script></head><body>',
    '<section id="requirements">',
    req('FR-1', 'A virtual package', 'The grid renders only the rows in view &amp; a buffer.'),
    req(
      'FR-3',
      'The tests of the virtualizer',
      'The tests of the old virtualizer pass on the new one.',
    ),
    req('NFR-1', 'Fast scroll', 'A scroll of 10,000 rows keeps 60 frames a second.'),
    '</section>',
    '<section id="work">',
    work('WI-7', 'FR-1', 'Add the virtual package'),
    work('WI-8', 'FR-3 NFR-1', 'Port the virtualizer tests'),
    '</section>',
    '<section id="decisions">',
    '  <article class="decision" id="DEC-2" data-kind="technical" data-reqs="FR-3">',
    '    <h3><span class="decision-id">DEC-2</span>Port the tests first</h3>',
    '    <p>The old tests show what the new virtualizer must do.</p>',
    '  </article>',
    '</section></body></html>',
  ].join('\n')
}

/**
 * The PRD page of the plan "Playwright driver" of joegaudet/harnessed, the data set of the design
 * canvas: FR-1 to FR-9, NFR-1 to NFR-3, WI-1 to WI-5, and the decisions DEC-1 and DEC-2.
 */
export function harnessedPlanPage(): string {
  // The criteria of skillsaw prd build: a `ul.ac` item for each criterion, with a <br> after each
  // part. A criterion with a test names it with data-test="<path>#<scenario>".
  type Criterion = string[] | { test: string; parts: string[] }
  const item = (criterion: Criterion) => {
    const { test, parts } = Array.isArray(criterion) ? { test: '', parts: criterion } : criterion
    const attr = test ? ` data-test="${test}"` : ''
    return `<li${attr}>${parts.map(part => part.replace(/^(\w+)/, '<b>$1</b>')).join('<br>')}<br></li>`
  }
  const ac = (...criteria: Criterion[]) =>
    criteria.length === 0 ? '' : `\n    <ul class="ac">${criteria.map(item).join('')}</ul>`
  const req = (id: string, title: string, text: string, ...criteria: Criterion[]) =>
    `  <article class="req" id="${id}">\n    <h3><span class="req-id">${id}</span>${title}</h3>\n    <p>${text}</p>${ac(...criteria)}\n  </article>`
  const work = (id: string, reqs: string, title: string) =>
    `  <article class="work" id="${id}" data-reqs="${reqs}" data-team="HAR">\n    <h3><span class="work-id">${id}</span>${title}</h3>\n    <p>The work of ${id}.</p>\n  </article>`
  const decision = (id: string, reqs: string, title: string, text: string) =>
    `  <article class="decision" id="${id}" data-reqs="${reqs}">\n    <h3><span class="decision-id">${id}</span>${title}</h3>\n    <p>${text}</p>\n  </article>`
  return [
    '<!doctype html><html><head><title>Playwright driver</title></head><body>',
    // The meta of skillsaw prd build.
    '<header><div class="overline">Product requirements</div><h1>Playwright driver</h1>',
    '<dl class="meta">',
    '<div><dt>Status</dt><dd data-meta="status" data-status="approved"><span class="tag">Approved</span></dd></div>',
    '<div><dt>Owner</dt><dd data-meta="owner">Joe Gaudet</dd></div>',
    '<div><dt>Updated</dt><dd data-meta="updated"><time>2026-12-03</time></dd></div>',
    '</dl></header>',
    '<section id="requirements">',
    req(
      'FR-1',
      'One browser for a suite',
      'The runner starts one browser for a suite and stops it when the suite ends.',
    ),
    req(
      'FR-2',
      'One driver interface',
      'A driver implements the one driver interface of the harness.',
    ),
    req(
      'FR-3',
      'Three browsers',
      'A suite runs in Chromium, Firefox and WebKit with no change to its tests.',
      {
        test: 'packages/playwright/tests/driver.test.ts#three browsers run the same suite',
        parts: [
          'Given a suite',
          'When it runs',
          'Then it runs in Chromium, Firefox and WebKit with the same tests',
        ],
      },
    ),
    req(
      'FR-4',
      'A trace for a failed test',
      'A failed test keeps its Playwright trace and a screenshot.',
      {
        test: 'packages/playwright/tests/trace.test.ts#a failed test writes its trace',
        parts: [
          'Given a test that fails',
          'When the suite ends',
          'Then the output folder has its trace and a screenshot',
        ],
      },
    ),
    req('FR-5', 'No Playwright type', 'The driver interface has no Playwright type in it.'),
    req(
      'FR-6',
      'The options of a suite',
      'The driver reads the browser, the viewport and the time limit from the suite.',
      [
        'Given a suite with an option that is not correct',
        'When the suite starts',
        'Then the run stops and names the option',
      ],
    ),
    req('FR-7', 'Fixtures', 'Fixtures give each test a fresh page and a signed-in user.'),
    req('FR-8', 'A first suite', 'The guide shows a first suite with the driver in five steps.'),
    req(
      'FR-9',
      'The options in the guide',
      'The guide lists each option of the driver with its default.',
    ),
    req('NFR-1', 'A fast start', 'A suite of 200 tests starts its first test in 3 s or less.'),
    req('NFR-2', 'No shared context', 'No two tests share a browser context.', [
      'Given two tests',
      'When they run',
      'Then each test has its own browser context',
    ]),
    req('NFR-3', 'No new dependency', 'The fixtures add no runtime dependency to the harness.'),
    '</section>',
    '<section id="work">',
    work('WI-1', 'FR-1 NFR-1', 'The runner, on its own'),
    work('WI-2', 'FR-2 FR-5', 'The driver interface'),
    work('WI-3', 'FR-3 FR-4 FR-6 NFR-2', 'The Playwright driver'),
    work('WI-4', 'FR-7 NFR-3', 'The fixtures'),
    work('WI-5', 'FR-8 FR-9', 'The guide of the driver'),
    '</section>',
    '<section id="decisions">',
    decision(
      'DEC-1',
      'FR-3',
      'Three browsers from the first release',
      'The first release runs Chromium, Firefox and WebKit.',
    ),
    decision(
      'DEC-2',
      'FR-1 FR-2',
      'The runner owns the browser',
      'The runner owns the browser, and the driver only drives it.',
    ),
    '</section></body></html>',
  ].join('\n')
}

/**
 * The answer of the page query (KilnPage), from its variables: the text of each page by
 * `owner/name:path`, at any commit. A page that is not in `pages` is not there. A page with `truncated` comes
 * back cut, as GitHub cuts a blob over 512,000 bytes (spike FW-4).
 */
export function pageAnswer(
  pages: Record<string, string | { text: string; truncated: true }> = {
    'joegaudet/ember-lattice:docs/prd/2026-12-01-lattice-plan/index.html': latticePlanPage(),
  },
) {
  return (variables: Record<string, unknown>): GraphQLAnswer<unknown> => {
    const key = `${String(variables.owner)}/${String(variables.name)}:${String(variables.expression).replace(/^[^:]*:/, '')}`
    const page = pages[key]
    const object =
      page === undefined
        ? null
        : typeof page === 'string'
          ? { text: page, isTruncated: false }
          : { text: page.text, isTruncated: true }
    return {
      data: { repository: { object } },
      rateLimit: { cost: 1, remaining: 4987, resetAt: '2026-12-04T21:00:00Z' },
    }
  }
}

const NOTEBOOK = 'prd/2026-11-03-notebook-export-jobs'
const NOTEBOOK_ITEMS = [
  'The export job',
  'The job queue',
  'The PDF writer',
  'The CSV writer',
  'The export dialog',
]

/**
 * links.json of joegaudet/ember-lattice with a second plan, "Notebook export jobs": 5 work items,
 * WI-1 to WI-5, with the issues NB-1 to NB-5 (FR-19 of the ladders and insights PRD).
 */
export function notebookLinks() {
  const base = latticeLinks()
  const issues: Record<string, string[]> = { ...base.issues }
  const items: Record<string, unknown> = { ...base.items }
  NOTEBOOK_ITEMS.forEach((title, i) => {
    const key = `${NOTEBOOK}#WI-${i + 1}`
    issues[`NB-${i + 1}`] = [key]
    items[key] = {
      title,
      issue: null,
      reqs: [`FR-${i + 1}`],
      decisions: [],
      adrs: [],
      depends: i === 0 ? [] : [`WI-${i}`],
    }
  })
  const page = {
    title: 'Notebook export jobs',
    kind: 'prd',
    path: `docs/${NOTEBOOK}/index.html`,
    onePager: null,
    tracker: null,
  }
  return { ...base, issues, items, pages: { ...base.pages, [NOTEBOOK]: page } }
}

/**
 * Stack #40 of joegaudet/ember-lattice: one pull request for each work item of the notebook plan,
 * #401 to #405, top first. Each branch names its issue, NB-1 to NB-5.
 */
export function notebookNodes(): ListNode[] {
  const stack = { number: 40, size: NOTEBOOK_ITEMS.length, baseRefName: 'main' }
  return NOTEBOOK_ITEMS.map((title, i) =>
    listNode({
      number: 401 + i,
      title,
      headRefName: `nb-${i + 1}-export`,
      baseRefName: i === 0 ? 'main' : `nb-${i}-export`,
      stack,
      stackEntry: { position: i + 1 },
    }),
  ).reverse()
}

/**
 * tree.json of joegaudet/ember-lattice with one polish round for each pull request of Stack #40,
 * and the compare answers that say no commit came after the round (FR-14, FR-19).
 */
export function notebookPolish(): { tree: string; rest: Array<[string, { data: unknown }]> } {
  const artifacts: Record<string, unknown> = {}
  const rest: Array<[string, { data: unknown }]> = []
  NOTEBOOK_ITEMS.forEach((title, i) => {
    const number = 401 + i
    const head = `c${number}01`
    artifacts[`polish/nb-${i + 1}-export`] = {
      title,
      branch: `nb-${i + 1}-export`,
      pr: number,
      state: 'open',
      rungs: [
        {
          round: 1,
          rounds: 1,
          date: '2026-12-05',
          author: 'Joe Gaudet (agent)',
          url: `https://joegaudet.com/ember-lattice/quality/nb-${i + 1}/index.html`,
          head,
          health: [70, 80],
          open: {},
        },
      ],
    }
    rest.push([
      `GET /repos/joegaudet/ember-lattice/compare/${head}...${`${number}`.padStart(40, '0')}?per_page=1`,
      { data: { status: 'identical', ahead_by: 0, behind_by: 0 } },
    ])
  })
  const tree = { title: 'Ember Lattice', owner: 'joegaudet', groups: [], place: {}, artifacts }
  return { tree: JSON.stringify(tree), rest }
}
