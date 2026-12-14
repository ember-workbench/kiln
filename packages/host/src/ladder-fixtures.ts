// The recorded tree.json of a branch with a polish ladder, and the answer of the ladders query
// (KilnLadders, FR-13 of the ladders and insights PRD). The shapes follow laddersQuery of
// @kiln/github, which tests/queries.test.ts checks against the GitHub schema (FW-1).
import type { GraphQLAnswer } from '@kiln/github'

/**
 * tree.json of the skillsaw example knowledge base, as skillsaw tree build wrote it: the ladder of
 * the branch feat/design-skill, with 2 rungs. From site/examples/skillsaw/tree.json of
 * joegaudet/skillsaw at commit 50acd3db01621959f3e628e123f7937d259cb41d.
 */
export function skillsawTree() {
  return {
    title: 'Knowledge base of the examples',
    owner: 'switchyard',
    groups: [
      {
        id: 'coverage',
        title: 'Coverage command',
        summary: 'The plan, the review, the requirements and the first decision.',
      },
      {
        id: 'fetch',
        title: 'Fetch, with retries',
        summary: 'The proof that the example app works.',
      },
      {
        id: 'quality',
        title: 'Branch feat/design-skill',
        summary: 'Three quality reports: before and after two polish rounds.',
      },
    ],
    place: {
      'one-pager/2026-12-02-coverage-command': {
        group: 'coverage',
      },
      'walkthrough/2026-12-02-fetch-with-retries': {
        group: 'fetch',
      },
      'quality/2026-12-02-feat-design-skill': {
        group: 'quality',
        order: 1,
      },
      'quality/2026-12-02-feat-design-skill-02': {
        group: 'quality',
        order: 2,
      },
      'quality/2026-12-02-feat-design-skill-03': {
        group: 'quality',
        order: 3,
      },
    },
    up: {
      title: 'Ember Workbench',
      url: 'https://ember-workbench.dev/knowledge-base/',
    },
    artifacts: {
      'polish/feat-design-skill': {
        title: 'feat: design a machine as one interactive page',
        branch: 'feat/design-skill',
        state: 'open',
        parent: 'quality/2026-12-02-feat-design-skill',
        parentFrom: 'flag',
        rungs: [
          {
            round: 1,
            rounds: 2,
            date: '2026-12-02',
            author: 'Joe Gaudet (agent)',
            url: 'https://joegaudet.com/skillsaw/examples/skillsaw/quality/2026-12-02-feat-design-skill-02/index.html',
            head: 'c70d6f5',
            health: [64, 69],
            open: {
              Important: 8,
              Nit: 8,
            },
          },
          {
            round: 2,
            rounds: 2,
            date: '2026-12-02',
            author: 'Joe Gaudet (agent)',
            url: 'https://joegaudet.com/skillsaw/examples/skillsaw/quality/2026-12-02-feat-design-skill-03/index.html',
            head: '32303eb',
            health: [69, 74],
            open: {
              Important: 5,
              Nit: 9,
            },
          },
        ],
      },
    },
  }
}

/**
 * The answer of the ladders query, from its variables: `trees` gives the text of tree.json for a
 * head commit, and each other head has no tree.json.
 */
export function laddersAnswer(trees: Record<string, string> = {}) {
  return (variables: Record<string, unknown>): GraphQLAnswer<unknown> => {
    const data: Record<string, unknown> = {}
    for (const [name, expression] of Object.entries(variables)) {
      const index = /^e(\d+)$/.exec(name)?.[1]
      if (index === undefined) continue
      const text = trees[String(expression).split(':')[0] ?? '']
      data[`p${index}`] = { tree: text === undefined ? null : { text, isTruncated: false } }
    }
    return { data, rateLimit: { cost: 1, remaining: 4987, resetAt: '2026-12-04T21:00:00Z' } }
  }
}

/** A finding of a rung (FR-16): RungFinding of packages/cli/src/tree/core.ts of skillsaw. */
function finding(
  severity: string,
  pass: string,
  state: string,
  text: string,
  file: string,
  line?: number,
) {
  return { pass, severity, file, ...(line === undefined ? {} : { line }), state, finding: text }
}

/** The findings of each round of #226 (FR-16). #229 has an older rung, with no findings. */
// A function, not a constant: a call at the top of the module stays in the PWA bundle.
const findings226 = () => [
  [
    finding(
      'Important',
      'code-quality',
      'fixed',
      'measure() reads the layout in a loop.',
      'packages/virtual/src/measure.ts',
      40,
    ),
  ],
  [
    finding(
      'Nit',
      'code-quality',
      'fixed',
      'The name m is short.',
      'packages/virtual/src/measure.ts',
      12,
    ),
    finding(
      'Important',
      'code-review',
      'not-fixed',
      'The test does not wait for the observer.',
      'packages/virtual/tests/measure.test.ts',
    ),
  ],
]

/** A rung of the polish fixtures, with the health after the round. */
function rung(
  round: number,
  rounds: number,
  head: string,
  health: [number, number],
  findings?: unknown[],
) {
  return {
    ...(findings === undefined ? {} : { findings }),
    round,
    rounds,
    date: '2026-12-05',
    author: 'Joe Gaudet (agent)',
    url: `https://claude.ai/artifact/Round${round}`,
    head,
    health,
    open: { Important: 1 },
  }
}

/**
 * tree.json of joegaudet/ember-lattice with the ladders of Stack #12 (FR-14 and FR-15 of the
 * ladders and insights PRD): #226 has 2 rungs, health 72 and then 81, each with its findings
 * (FR-16), and #229 has 1 older rung with no findings, health 74. #224 and #231 have no ladder.
 */
export function polishTree() {
  return {
    title: 'Ember Lattice',
    owner: 'joegaudet',
    groups: [],
    place: {},
    artifacts: {
      'polish/virtual-port-tests': {
        title: 'Port the virtualizer test file',
        branch: 'virtual/port-tests',
        pr: 226,
        state: 'open',
        rungs: [
          rung(1, 2, 'b226001', [64, 72], findings226()[0]),
          rung(2, 2, 'b226002', [72, 81], findings226()[1]),
        ],
      },
      'polish/virtual-measure': {
        title: 'Measure rows with ResizeObserver',
        branch: 'virtual/measure',
        pr: 229,
        state: 'open',
        rungs: [rung(1, 1, 'b229001', [70, 74])],
      },
    },
  }
}

/**
 * The answers of the compare call (FR-15) for the ladders of polishTree, at the head commits of
 * stack12Nodes: #226 was rebased onto a new base after its last round (diverged), and #229 has
 * one commit after its last round (ahead). The fields are those of commit-comparison.
 */
export function polishRest(): Array<[string, { data: unknown }]> {
  const head = (n: number) => `${n}`.padStart(40, '0')
  const path = (rung: string, n: number) =>
    `GET /repos/joegaudet/ember-lattice/compare/${rung}...${head(n)}?per_page=1`
  return [
    [path('b226002', 226), { data: { status: 'diverged', ahead_by: 0, behind_by: 1 } }],
    [path('b229001', 229), { data: { status: 'ahead', ahead_by: 1, behind_by: 0 } }],
  ]
}

/** A rung of Stack #5 of joegaudet/harnessed: the health before and after, and the open findings. */
function harnessedRung(
  round: number,
  rounds: number,
  head: string,
  health: [number, number],
  open: Record<string, number>,
  report: { date?: string; url?: string; findings?: unknown[]; level?: string } = {},
) {
  return {
    ...(report.findings === undefined ? {} : { findings: report.findings }),
    ...(report.level === undefined ? {} : { level: report.level }),
    round,
    rounds,
    date: report.date ?? '2026-12-03',
    author: report.url ? 'kiln[bot]' : 'Joe Gaudet (agent)',
    url: report.url ?? `https://claude.ai/artifact/Har${head}`,
    head,
    health,
    open,
  }
}

const DRIVER = 'packages/playwright/src/driver.ts'
const LAUNCH = 'packages/playwright/src/launch.ts'
const TRACE = 'packages/playwright/src/trace.ts'
const VIEWPORT = 'packages/playwright/src/viewport.ts'

/**
 * The rounds of #144 on the board PullRequest of the design canvas: the head, the date, the page
 * key of the report in the quality folder (`report=repo`), and the findings of each round.
 */
export const harnessedRounds144 = () =>
  [
    {
      head: '5c1d2aa',
      date: '2026-12-04',
      findings: [
        finding(
          'Important',
          'code-review',
          'fixed',
          'The driver starts a browser for each test. Start one for each worker.',
          DRIVER,
          48,
        ),
        finding(
          'Important',
          'code-quality',
          'not-fixed',
          'CQ-CC: launch has a complexity of 14. The limit is 10.',
          LAUNCH,
          12,
        ),
        finding(
          'Important',
          'security',
          'not-fixed',
          'The trace path comes from an environment variable with no check.',
          TRACE,
          21,
        ),
        finding(
          'Nit',
          'simplify',
          'not-fixed',
          'Two helpers build the same viewport. Keep one.',
          VIEWPORT,
          9,
        ),
      ],
    },
    {
      head: '8e04b71',
      date: '2026-12-05',
      findings: [
        finding(
          'Important',
          'code-quality',
          'fixed',
          'CQ-CC: launch has a complexity of 14. The limit is 10.',
          LAUNCH,
          12,
        ),
        finding(
          'Important',
          'security',
          'fixed',
          'The trace path comes from an environment variable with no check.',
          TRACE,
          21,
        ),
        finding(
          'Nit',
          'simplify',
          'accepted',
          'Two helpers build the same viewport. Keep one.',
          VIEWPORT,
          9,
        ),
        finding(
          'Nit',
          'code-quality',
          'not-fixed',
          'The timeout 30000 has no name. Use DEFAULT_TIMEOUT.',
          DRIVER,
          77,
        ),
      ],
    },
    {
      head: 'a1c9e02',
      date: '2026-12-06',
      findings: [
        finding(
          'Nit',
          'code-quality',
          'fixed',
          'The timeout 30000 has no name. Use DEFAULT_TIMEOUT.',
          DRIVER,
          77,
        ),
        finding(
          'Nit',
          'code-review',
          'fixed',
          'close does not wait for the trace to flush.',
          DRIVER,
          103,
        ),
      ],
    },
  ].map(round => ({ ...round, url: `quality/${round.date}-feat-playwright-driver` }))

/**
 * tree.json of joegaudet/harnessed with the ladders of Stack #5, the data set of the design
 * canvas (FR-14, FR-15), on the 0 to 100 scale of skillsaw: #141 has 2 rounds (71 → 86), #142 has 1
 * round (79 → 84) and 2 commits after it, and #144 has 3 rounds (36 → 100), each with its findings
 * and a report page in the quality folder (FR-16). The health of #144 is the health of its report
 * pages (report-fixtures.ts). #145 has no ladder. The compare answers are in
 * `harnessedPolishRest`.
 */
export function harnessedPolishTree() {
  const ROUNDS = harnessedRounds144()
  const ladder = (title: string, branch: string, pr: number, rungs: unknown[]) => ({
    title,
    branch,
    pr,
    state: 'open',
    rungs,
  })
  return {
    title: 'Harnessed',
    owner: 'joegaudet',
    groups: [],
    place: {},
    artifacts: {
      'polish/feat-extract-runner': ladder('Extract the runner', 'feat/extract-runner', 141, [
        harnessedRung(1, 2, 'e141a01', [71, 80], { Important: 1 }, { level: 'low' }),
        harnessedRung(2, 2, '7d20b1e', [80, 86], {}, { level: 'low' }),
      ]),
      'polish/feat-driver-interface': ladder(
        'Add the driver interface',
        'feat/driver-interface',
        142,
        [harnessedRung(1, 1, 'c142a01', [79, 84], { Important: 1 }, { level: 'medium' })],
      ),
      'polish/feat-playwright-driver': ladder(
        'Add the Playwright driver',
        'feat/playwright-driver',
        144,
        [
          harnessedRung(
            1,
            3,
            '5c1d2aa',
            [36, 52],
            { Important: 2, Nit: 1 },
            { ...ROUNDS[0], level: 'medium' },
          ),
          harnessedRung(2, 3, '8e04b71', [52, 89], { Nit: 1 }, { ...ROUNDS[1], level: 'medium' }),
          harnessedRung(3, 3, 'a1c9e02', [89, 100], {}, { ...ROUNDS[2], level: 'medium' }),
        ],
      ),
    },
  }
}

/**
 * The compare answers (FR-15) for the ladders of harnessedPolishTree at the heads of stack5Nodes:
 * #141 and #144 are at the head of their last round, and #142 has 2 commits after its round.
 */
export function harnessedPolishRest(): Array<[string, { data: unknown }]> {
  const head = (n: number) => `${n}`.padStart(40, '0')
  const path = (rung: string, n: number) =>
    `GET /repos/joegaudet/harnessed/compare/${rung}...${head(n)}?per_page=1`
  return [
    [path('7d20b1e', 141), { data: { status: 'identical', ahead_by: 0, behind_by: 0 } }],
    [path('c142a01', 142), { data: { status: 'ahead', ahead_by: 2, behind_by: 0 } }],
    [path('a1c9e02', 144), { data: { status: 'identical', ahead_by: 0, behind_by: 0 } }],
  ]
}
