import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { GridHarness } from '@ember-lattice/test-support'
import { GuideBarHarness, GuideNavHarness, GuidePageHarness } from '@kiln/test-support'
import { a11yAudit } from 'docs-app/tests/helpers/a11y-audit'

const SITE = 'https://ember-workbench.dev/kiln/'
const MOCKUPS = `${SITE}docs/one-pagers/2026-12-05-kiln-tracker/ui/`

/**
 * The pages of the contents, in order: the name, the heading, and the status. A page of a feature
 * that Kiln does not have yet says so at the top (AGENTS.md: the guide describes only what Kiln
 * has). A page of a feature that Kiln has shows no status.
 */
const PAGES: [name: string, heading: string, status: string][] = [
  ['Overview', 'The Kiln guide', ''],
  ['Install the desktop app', 'Install the desktop app', ''],
  ['Use the PWA', 'Use the PWA', ''],
  ['Sign in', 'Sign in', ''],
  ['Try the demo', 'Try the demo', ''],
  ['The stack list', 'The stack list', ''],
  ['The pull request page', 'The pull request page', ''],
  ['Links to the plan', 'Links to the plan', ''],
  [
    'The tracker',
    'The tracker',
    'Planned. The engine is built and tested in @kiln/tracker. The screens and the server are not built.',
  ],
  [
    'Issues and keys',
    'Issues and keys',
    'In progress. The issue list, the board and the issue panel are built, behind the flag tracker.issues. The swimlanes, the table, the sheet and the saved views are built, behind the flag tracker.views. The palette and search are built, behind the flag tracker.palette. The co-edit of the issue text and its named versions are not built.',
  ],
  [
    'Projects, cycles and triage',
    'Projects, cycles and triage',
    'In progress. Projects, initiatives, cycles, triage, the inbox, subscriptions and links are built, behind the flag tracker.planning. File uploads, comments in the inbox and the export of these records are not built.',
  ],
  [
    'Import a plan',
    'Import a plan',
    'In progress. The import from the story stick is built, behind the flag tracker.import. The issue tools for agents are built on the server, and the server is not deployed.',
  ],
  [
    'Pull requests move issues',
    'Pull requests move issues',
    'In progress. The server moves issues on the pull request events of GitHub. The server is not deployed, and the Kiln GitHub App has no webhook yet.',
  ],
  [
    'Linear and imports',
    'Linear and imports',
    'In progress. The server links a team to Linear, sends the edits to Linear, reads its webhook and imports Linear, Jira and GitHub Issues. The edits are behind the flag tracker.linear. The import has no screen, and the server is not deployed.',
  ],
  [
    'Estimates and the story stick',
    'Estimates and the story stick',
    'In progress. The story stick of a plan and the stick over the issues of a project or a cycle are built, behind flags. The stick of a view, the drag to a lane and the arrow of a blocker are not built.',
  ],
  [
    'Forecasts and the range check',
    'Forecasts and the range check',
    'In progress. The forecast panel, the Plan card, the hints and the insights of the estimates are built, behind the flag tracker.forecast. The forecast route of the server is not built.',
  ],
  [
    'Rollouts and the Live state',
    'Rollouts and the Live state',
    'In progress. The server moves issues to In release and Live, files OPS issues, and sends the metrics of each variation. It waits for the guards of Benchdog, and it is not deployed.',
  ],
  [
    'Operate and the flag sources',
    'Operate and the flag sources',
    'In progress. Operate and the flag sources are built, behind the flag tracker.operate. The guard metrics and the issues of Benchdog are not built. The Benchdog in the Kiln server is built, and it is not deployed.',
  ],
  [
    'Feature cycles and predictions',
    'Feature cycles and predictions',
    'In progress. Insights shows the feature cycles, behind the flag tracker.cycles. The server is not deployed, and the issue panel does not show the cycle yet.',
  ],
  [
    'Types, fields, templates and rules',
    'Types, fields, templates and rules',
    'In progress. Issue types, custom fields, templates and rules are built, behind the flag tracker.parity. The server is not deployed, so the rules do not run yet.',
  ],
  [
    'The database',
    'The database',
    'In progress. The Kiln server keeps the key ledger and the projection. The server is not deployed.',
  ],
  [
    'Run your own server',
    'Run your own server',
    'In progress. The Docker image, the Compose file and till.yml are built. No release publishes the image, and the desktop app cannot use a server yet.',
  ],
  [
    'Agents take ready work',
    'Agents take ready work',
    'In progress. The agent tokens, the MCP tools and the checks of an agent are built on the server. The server is not deployed. The MCP tools of the desktop app and "Work this issue" in the Claude panel are not built.',
  ],
  [
    'Teams, roles and webhooks',
    'Teams, roles and webhooks',
    'In progress. The members, the roles and the webhooks out are built on the server, with no screen. The server is not deployed.',
  ],
  [
    'Flag sources',
    'Flag sources',
    'In progress. The engine reads Benchdog, Waffle, GitHub deployments, LaunchDarkly, Unleash, GrowthBook, Statsig and Vercel Flags. The server and Operate read the sources. The server is not deployed.',
  ],
  [
    'Kiln and Lumberyard',
    'Kiln and Lumberyard',
    'Planned. Today, a plan link opens the plan on claude.ai or on GitHub Pages.',
  ],
]

module('Acceptance | the guide', function (hooks) {
  setupApplicationTest(hooks)

  test('the contents list each page, in order, in four groups', async function () {
    await visit('/')
    const nav = new GuideNavHarness(ember())
    await nav.pages().should.eql(PAGES.map(([name]) => name))
    await nav.groups().should.eql(['Start', 'Review', 'Plan', 'Connect'])
  })

  for (const [name, heading, status] of PAGES) {
    test(`the page "${name}" opens from the contents, says its status, and passes the audit`, async function () {
      await visit('/')
      await new GuideNavHarness(ember()).open(name)
      const page = new GuidePageHarness(ember())
      await page.title().should.equal(heading)
      await page.status().should.equal(status)
      await a11yAudit()
    })
  }

  test('the bar links to each part of the Kiln site', async function () {
    await visit('/')
    await new GuideBarHarness(ember())
      .links()
      .should.eql([
        'Ember Workbench → https://ember-workbench.dev/',
        `Kiln → ${SITE}`,
        'Tools → https://ember-workbench.dev/#tools',
        `Guide → ${SITE}guide/`,
        `Docs → ${SITE}docs/index.html`,
        `Stories → ${SITE}stories/`,
        `Demo → ${SITE}demo/`,
        'GitHub → https://github.com/ember-workbench/kiln',
        'Search → https://ember-workbench.dev/?q=',
      ])
  })

  test('the overview walks through review, the tracker and Lumberyard', async function () {
    await visit('/')
    const page = new GuidePageHarness(ember())
    await page
      .sections()
      .should.eql([
        'Review stacks of pull requests',
        'Plan the work: the tracker',
        'Kiln and Lumberyard',
        'The desktop app and the PWA',
        'Where to start',
      ])
    await page.linksOut().should.include(`Open Kiln → ${SITE}app/`)
    await page.linksOut().should.include(`Try the demo → ${SITE}demo/`)
    await page.linksOut().should.include('GitHub → https://github.com/ember-workbench/kiln')
    await page.linksOut().should.include(`Knowledge base → ${SITE}docs/`)
  })

  test('the demo page links to the demo, to each screen of Stack #5, to its story stick and to the four screens of the tracker plan', async function () {
    await visit('/demo')
    const page = new GuidePageHarness(ember())
    await page.linksOut().should.include(`Open the demo → ${SITE}demo/`)
    await page.linksOut().should.include(`Stack #5 → ${SITE}demo/#/stack/joegaudet/harnessed/5`)
    await page
      .linksOut()
      .should.include(
        `The plan Playwright driver → ${SITE}demo/#/plan/joegaudet/harnessed/prd/2026-12-01-playwright-driver`,
      )
    await page
      .linksOut()
      .should.include(`the polish ladder of #144 → ${SITE}demo/#/pr/joegaudet/harnessed/144/polish`)
    await page
      .linksOut()
      .should.include(`Coder insights → ${SITE}demo/#/repo/joegaudet/harnessed/insights`)
    await page
      .linksOut()
      .should.include(
        `Open the story stick → ${SITE}demo/#/stick/joegaudet/harnessed/2026-12-01-playwright-driver`,
      )
    await page.linksOut().should.include(`The issue list → ${MOCKUPS}issues.html`)
    await page.linksOut().should.include(`The story stick → ${MOCKUPS}story-stick.html`)
    await page.linksOut().should.include(`Feature cycles → ${MOCKUPS}cycles.html`)
    await page.linksOut().should.include(`Operate → ${MOCKUPS}operate.html`)
  })

  test('the Lumberyard page tells what works today, and what the two plans add', async function () {
    await visit('/lumberyard')
    await new GuidePageHarness(ember())
      .sections()
      .should.eql([
        'What Lumberyard is',
        'Today: links from links.json',
        'Planned: a link to the comments',
        'Planned: the Linked panel',
        'From a plan to a release',
        'Three apps, three GitHub Apps',
      ])
  })

  test('the flag sources page gives the three levels, the two ways to read Waffle, the providers and the settings', async function () {
    await visit('/flag-sources')
    const page = new GuidePageHarness(ember())
    await page
      .sections()
      .should.eql([
        'Three levels',
        'No flag provider: GitHub deployments',
        'Waffle',
        'The providers',
        'Settings',
        'Halts and the halt rate',
        'Why not OpenFeature',
      ])
    await page
      .linksOut()
      .should.include('django-waffle → https://github.com/django-waffle/django-waffle')
  })

  test('the agents page tells how to make a token and connect Foreman or Claude Code', async function () {
    await visit('/agents')
    await new GuidePageHarness(ember())
      .sections()
      .should.eql([
        'What an agent can do',
        'Make a token for an agent',
        'Connect an agent',
        'An agent in the room of its team',
      ])
  })

  test('the PWA page sends the reader to the app at /kiln/app/', async function () {
    await visit('/pwa')
    await new GuidePageHarness(ember())
      .linksOut()
      .should.include(`ember-workbench.dev/kiln/app/ → ${SITE}app/`)
  })

  /** The reference tables of the guide are Lattice grids: the route, the grid label, the rows. */
  const TABLES: [route: string, label: string, rows: number, column: string, cell: string][] = [
    [
      '/tracker',
      'The parts of the engine',
      7,
      'Part',
      'The schedule: bars by blockers and by lanes',
    ],
    ['/feature-cycles', 'The stages of a feature cycle', 5, 'Stage', 'Build'],
    ['/database', 'The database settings', 7, 'Variable', 'KILN_DATABASE_URL'],
    ['/feature-cycles', 'The flag sources of a feature cycle', 3, 'Source', 'Benchdog'],
    ['/flag-sources', 'The levels of a flag source', 3, 'Level', 'No flag provider'],
    ['/flag-sources', 'The flag providers', 8, 'Source', 'Benchdog'],
    ['/flag-sources', 'The flag source settings', 16, 'Name', 'KILN_FLAGS_ENVIRONMENT'],
  ]

  for (const [route, label, rows, column, cell] of TABLES) {
    test(`the page ${route} shows "${label}" in a Lattice grid`, async function () {
      await visit(route)
      const grid = GridHarness.named(ember(), label)
      await grid.rowCount().should.equal(rows)
      await grid.cell(0, column).text().should.equal(cell)
    })
  }
})
