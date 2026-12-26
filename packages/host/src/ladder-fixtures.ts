// The recorded tree.json of a branch with a polish ladder, and the answer of the ladders query
// (KilnLadders, FR-13 of the ladders and insights PRD). The shapes follow laddersQuery of
// @kiln/github, which tests/queries.test.ts checks against the GitHub schema (FW-1).
import type { GraphQLAnswer } from '@kiln/github'

const SKILLSAW_TREE = {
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

/**
 * tree.json of the skillsaw example knowledge base, as skillsaw tree build wrote it: the ladder of
 * the branch feat/design-skill, with 2 rungs. From site/examples/skillsaw/tree.json of
 * joegaudet/skillsaw at commit 50acd3db01621959f3e628e123f7937d259cb41d.
 */
export function skillsawTree() {
  return structuredClone(SKILLSAW_TREE)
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

/** A finding of a rung (FR-16), as a row. */
type FindingRow = [
  severity: string,
  pass: string,
  state: string,
  text: string,
  file: string,
  line?: number,
]

/** A finding of a rung (FR-16): RungFinding of packages/cli/src/tree/core.ts of skillsaw. */
const finding = ([severity, pass, state, text, file, line]: FindingRow) => ({
  pass,
  severity,
  file,
  ...(line === undefined ? {} : { line }),
  state,
  finding: text,
})

/** The findings of each round of #226 (FR-16). #229 has an older rung, with no findings. */
const FINDINGS_226: [FindingRow[], FindingRow[]] = [
  [
    [
      'Important',
      'code-quality',
      'fixed',
      'measure() reads the layout in a loop.',
      'packages/virtual/src/measure.ts',
      40,
    ],
  ],
  [
    ['Nit', 'code-quality', 'fixed', 'The name m is short.', 'packages/virtual/src/measure.ts', 12],
    [
      'Important',
      'code-review',
      'not-fixed',
      'The test does not wait for the observer.',
      'packages/virtual/tests/measure.test.ts',
    ],
  ],
]

/** A rung of the polish fixtures, with the health after the round. */
const rung = ({
  findings,
  ...fields
}: {
  round: number
  rounds: number
  head: string
  health: [number, number]
  findings?: unknown[]
}) => ({
  ...(findings === undefined ? {} : { findings }),
  round: fields.round,
  rounds: fields.rounds,
  date: '2026-12-05',
  author: 'Joe Gaudet (agent)',
  url: `https://claude.ai/artifact/Round${fields.round}`,
  head: fields.head,
  health: fields.health,
  open: { Important: 1 },
})

/** A ladder of a branch, as an artifact of tree.json. */
const ladder = (title: string, branch: string, pr: number, rungs: unknown[]) => ({
  title,
  branch,
  pr,
  state: 'open',
  rungs,
})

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
      'polish/virtual-port-tests': ladder(
        'Port the virtualizer test file',
        'virtual/port-tests',
        226,
        [
          rung({
            round: 1,
            rounds: 2,
            head: 'b226001',
            health: [64, 72],
            findings: FINDINGS_226[0].map(finding),
          }),
          rung({
            round: 2,
            rounds: 2,
            head: 'b226002',
            health: [72, 81],
            findings: FINDINGS_226[1].map(finding),
          }),
        ],
      ),
      'polish/virtual-measure': ladder('Measure rows with ResizeObserver', 'virtual/measure', 229, [
        rung({ round: 1, rounds: 1, head: 'b229001', health: [70, 74] }),
      ]),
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

/** A round of a ladder of Stack #5: the health before and after, and the open findings. */
interface HarnessedRound {
  round: number
  rounds: number
  head: string
  health: [number, number]
  open: Record<string, number>
  level: string
}

/** A rung of Stack #5 of joegaudet/harnessed, with its report page when the round has one. */
const harnessedRung = (
  { level, round, rounds, head, health, open }: HarnessedRound,
  report?: { date: string; url: string; findings: unknown[] },
) => ({
  ...(report === undefined ? {} : { findings: report.findings }),
  level,
  round,
  rounds,
  date: report?.date ?? '2026-12-03',
  author: report ? 'kiln[bot]' : 'Joe Gaudet (agent)',
  url: report?.url ?? `https://claude.ai/artifact/Har${head}`,
  head,
  health,
  open,
})

const DRIVER = 'packages/playwright/src/driver.ts'
const LAUNCH = 'packages/playwright/src/launch.ts'
const TRACE = 'packages/playwright/src/trace.ts'
const VIEWPORT = 'packages/playwright/src/viewport.ts'

/** The head, the date and the findings of each round of #144. */
const ROUNDS_144: { head: string; date: string; findings: FindingRow[] }[] = [
  {
    head: '5c1d2aa',
    date: '2026-12-04',
    findings: [
      [
        'Important',
        'code-review',
        'fixed',
        'The driver starts a browser for each test. Start one for each worker.',
        DRIVER,
        48,
      ],
      [
        'Important',
        'code-quality',
        'not-fixed',
        'CQ-CC: launch has a complexity of 14. The limit is 10.',
        LAUNCH,
        12,
      ],
      [
        'Important',
        'security',
        'not-fixed',
        'The trace path comes from an environment variable with no check.',
        TRACE,
        21,
      ],
      [
        'Nit',
        'simplify',
        'not-fixed',
        'Two helpers build the same viewport. Keep one.',
        VIEWPORT,
        9,
      ],
    ],
  },
  {
    head: '8e04b71',
    date: '2026-12-05',
    findings: [
      [
        'Important',
        'code-quality',
        'fixed',
        'CQ-CC: launch has a complexity of 14. The limit is 10.',
        LAUNCH,
        12,
      ],
      [
        'Important',
        'security',
        'fixed',
        'The trace path comes from an environment variable with no check.',
        TRACE,
        21,
      ],
      [
        'Nit',
        'simplify',
        'accepted',
        'Two helpers build the same viewport. Keep one.',
        VIEWPORT,
        9,
      ],
      [
        'Nit',
        'code-quality',
        'not-fixed',
        'The timeout 30000 has no name. Use DEFAULT_TIMEOUT.',
        DRIVER,
        77,
      ],
    ],
  },
  {
    head: 'a1c9e02',
    date: '2026-12-06',
    findings: [
      [
        'Nit',
        'code-quality',
        'fixed',
        'The timeout 30000 has no name. Use DEFAULT_TIMEOUT.',
        DRIVER,
        77,
      ],
      ['Nit', 'code-review', 'fixed', 'close does not wait for the trace to flush.', DRIVER, 103],
    ],
  },
]

/**
 * The rounds of #144 on the board PullRequest of the design canvas: the head, the date, the page
 * key of the report in the quality folder (`report=repo`), and the findings of each round.
 */
export const harnessedRounds144 = () =>
  ROUNDS_144.map(round => ({
    ...round,
    findings: round.findings.map(finding),
    url: `quality/${round.date}-feat-playwright-driver`,
  }))

/** The rounds of the ladders of #141, #142 and #144. Each round of #144 has a report page. */
const RUNGS_141: HarnessedRound[] = [
  { round: 1, rounds: 2, head: 'e141a01', health: [71, 80], open: { Important: 1 }, level: 'low' },
  { round: 2, rounds: 2, head: '7d20b1e', health: [80, 86], open: {}, level: 'low' },
]
const RUNGS_142: HarnessedRound[] = [
  {
    round: 1,
    rounds: 1,
    head: 'c142a01',
    health: [79, 84],
    open: { Important: 1 },
    level: 'medium',
  },
]
const RUNGS_144: HarnessedRound[] = [
  {
    round: 1,
    rounds: 3,
    head: '5c1d2aa',
    health: [36, 52],
    open: { Important: 2, Nit: 1 },
    level: 'medium',
  },
  { round: 2, rounds: 3, head: '8e04b71', health: [52, 89], open: { Nit: 1 }, level: 'medium' },
  { round: 3, rounds: 3, head: 'a1c9e02', health: [89, 100], open: {}, level: 'medium' },
]

/**
 * tree.json of joegaudet/harnessed with the ladders of Stack #5, the data set of the design
 * canvas (FR-14, FR-15), on the 0 to 100 scale of skillsaw: #141 has 2 rounds (71 → 86), #142 has 1
 * round (79 → 84) and 2 commits after it, and #144 has 3 rounds (36 → 100), each with its findings
 * and a report page in the quality folder (FR-16). The health of #144 is the health of its report
 * pages (report-fixtures.ts). #145 has no ladder. The compare answers are in
 * `harnessedPolishRest`.
 */
export function harnessedPolishTree() {
  const reports = harnessedRounds144()
  const rungs = (rounds: HarnessedRound[]) => structuredClone(rounds).map(r => harnessedRung(r))
  const driver = structuredClone(RUNGS_144).map((round, i) => harnessedRung(round, reports[i]))
  return {
    title: 'Harnessed',
    owner: 'joegaudet',
    groups: [],
    place: {},
    artifacts: {
      'polish/feat-extract-runner': ladder(
        'Extract the runner',
        'feat/extract-runner',
        141,
        rungs(RUNGS_141),
      ),
      'polish/feat-driver-interface': ladder(
        'Add the driver interface',
        'feat/driver-interface',
        142,
        rungs(RUNGS_142),
      ),
      'polish/feat-playwright-driver': ladder(
        'Add the Playwright driver',
        'feat/playwright-driver',
        144,
        driver,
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
