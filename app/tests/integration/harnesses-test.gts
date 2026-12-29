import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { on } from '@ember/modifier'
import { Button, DropdownMenu } from '@ember-joinery/ember'
import { LatticeGrid } from '@ember-lattice/ember'
import { configure, getConfig } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import ListSkeleton from 'kiln/components/stack-list/skeleton'
import InspectorSkeleton from 'kiln/components/shell/inspector-skeleton'
import RowsSkeleton from 'kiln/components/shell/rows-skeleton'
import {
  AccountMenuContentHarness,
  InspectorSkeletonHarness,
  ListSkeletonHarness,
  ListStateHarness,
  RowsSkeletonHarness,
  CoderInsightsHarness,
  ConnectionConfirmHarness,
  ConnectionsHarness,
  LadderStripHarness,
  PolishHarness,
  PolishReportHarness,
  PolishTabHarness,
  FilesHarness,
  PlanPageHarness,
  IssuePanelHarness,
  FlagInspectorHarness,
  IssuesHarness,
  IssueStickHarness,
  CyclesHarness,
  OperateHarness,
  EstimatesHarness,
  PlanningHarness,
  PrFrameHarness,
  PrInspectorHarness,
  StackInspectorHarness,
  SearchHarness,
  ShellHarness,
  SidebarHarness,
  StackListHarness,
  StackPageHarness,
  StickPlansHarness,
  PlanImportHarness,
  StickInspectorHarness,
  StoryStickHarness,
  TeamSettingsHarness,
  TreeHarness,
} from '@kiln/test-support'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

/** One row of the requirements grid of the Plan page fixture. */
const REQS = [{ id: 'FR-1', title: 'The job', items: 'WI-1', prs: '#401' }]

// The reads of the Kiln harnesses that the other tests cannot show alone (rebuild WI-4). Each test
// renders the markup that the harness reads, so a change of the markup breaks it here first. The
// markup has no Kiln styles, so it gives its own colours to the contrast check of axe.

module('Integration | the Kiln harnesses', function (hooks) {
  setupRenderingTest(hooks)

  test('TreeHarness reads the inner width of the Tree in CSS px', async function () {
    await render(
      <template>
        <div
          data-test-kiln-tree
          style='inline-size: 300px; padding-inline: 10px; color: #111; background: #fff'
        >Tree</div>
      </template>,
    )

    await new TreeHarness(ember()).width.should.equal(320)
    await a11yAuditChecked()
  })

  test('FilesHarness reads the kinds of the drawn rows, and the texts of the threads', async function () {
    await render(
      <template>
        <div data-test-kiln-files style='color: #111; background: #fff'>
          <div data-test-kiln-diff-row data-kind='file' data-path='src/a.ts'>src/a.ts</div>
          <div data-test-kiln-diff-row data-kind='thread' data-path='src/a.ts'>
            joegaudet: Export the type too.
          </div>
          <div data-test-kiln-diff-row data-kind='pair' data-path='src/a.ts'>1 - a 1 + b</div>
        </div>
      </template>,
    )
    const files = new FilesHarness(ember())

    await files.drawnKinds.should.eql(['file', 'thread', 'pair'])
    await files.threads.should.eql(['joegaudet: Export the type too.'])
    await a11yAuditChecked()
  })

  test('PrFrameHarness reads the notice of the frame', async function () {
    await render(
      <template>
        <div data-test-kiln-pr-frame style='color: #111; background: #fff'>
          <p data-test-kiln-pr-frame-notice>
            Kiln could not read 2 parts of this pull request.
          </p>
        </div>
      </template>,
    )

    await new PrFrameHarness(ember()).notice.should.equal(
      'Kiln could not read 2 parts of this pull request.',
    )
    await a11yAuditChecked()
  })

  test('PrFrameHarness reads an empty notice when the frame has none', async function () {
    await render(
      <template>
        <div data-test-kiln-pr-frame style='color: #111; background: #fff'>Frame</div>
      </template>,
    )

    await new PrFrameHarness(ember()).notice.should.equal('')
    await a11yAuditChecked()
  })

  test('ShellHarness reads no current link when no link of the nav marks the page', async function () {
    await render(
      <template>
        <div data-test-kiln-shell style='color: #111; background: #fff'>
          <nav aria-label='Kiln'>
            <a href='#/' data-test-kiln-nav-link>Stacks</a>
            <a href='#/stick' data-test-kiln-nav-link>Story stick</a>
          </nav>
        </div>
      </template>,
    )
    const shell = new ShellHarness(ember())

    await shell.nav.should.eql(['Stacks', 'Story stick'])
    await shell.navCurrent.should.equal('')
    await a11yAuditChecked()
  })

  test('ShellHarness reads the text of the search field of the sidebar', async function () {
    await render(
      <template>
        <div data-test-kiln-shell style='color: #111; background: #fff'>
          <button type='button' data-test-kiln-search>Search <kbd>⌘K</kbd></button>
        </div>
      </template>,
    )

    await new ShellHarness(ember()).searchLabel.should.equal('Search ⌘K')
    await a11yAuditChecked()
  })

  test('SidebarHarness reads the logo of the brand, or no logo when the mark shows a letter', async function () {
    await render(
      <template>
        <nav aria-label='Kiln' data-test-kiln-sidebar style='color: #111; background: #fff'>
          <img data-test-kiln-logo alt='' src='data:image/png;base64,iVBORw0KGgo=' />
          <span>Acme Review</span>
          <p data-test-kiln-built-on>Built on Kiln</p>
        </nav>
      </template>,
    )
    const sidebar = new SidebarHarness(ember())

    await sidebar.logo.should.equal('data:image/png;base64,iVBORw0KGgo=')
    await sidebar.builtOn.should.equal('Built on Kiln')
    await a11yAuditChecked()
  })

  test('SidebarHarness reads no logo when the head has none', async function () {
    await render(
      <template>
        <nav aria-label='Kiln' data-test-kiln-sidebar style='color: #111; background: #fff'>
          <span data-test-kiln-mark>K</span>
        </nav>
      </template>,
    )

    await new SidebarHarness(ember()).logo.should.equal('')
    await new SidebarHarness(ember()).builtOn.should.equal('')
    await a11yAuditChecked()
  })

  test('SidebarHarness reads the head, the Tracker group, the tree and the foot, and uses their controls', async function () {
    const pressed: string[] = []
    const press = (what: string) => () => pressed.push(what)
    await render(
      <template>
        <nav aria-label='Kiln' data-test-kiln-sidebar style='color: #111; background: #fff'>
          <button type='button' data-test-kiln-account-trigger {{on 'click' (press 'account')}}>
            <span data-test-kiln-mark>K</span>
            <span data-test-kiln-account-login>joegaudet</span>
          </button>
          <button
            type='button'
            data-test-kiln-search
            {{on 'click' (press 'search')}}
          >Search</button>
          <span data-test-kiln-tracker-state>HAR · Synced</span>
          <a
            href='#/stack/a/b/3'
            data-test-kiln-tree-line
            aria-current='true'
            data-test-kiln-tree-stack='a/b Stack #3'
            style='color: #111'
            {{on 'click' (press 'stack')}}
          >Plan b #3, 1 ready</a>
          <a
            href='#/pr/a/b/18/conversation'
            aria-current='page'
            data-signal='Checks run'
            data-test-kiln-tree-line
            data-test-kiln-tree-pr
            style='color: #111'
            {{on 'click' (press 'pr')}}
          >#18 Show the plan</a>
          <span hidden data-test-kiln-tree-line>hidden line</span>
          <div data-test-kiln-sidebar-foot>J joegaudet Updated 9:02 AM
            <a
              href='#/settings/white-label'
              style='color: #111'
              {{on 'click' (press 'settings')}}
            >Settings</a>
            <button
              type='button'
              aria-label='Use the dark theme'
              data-test-kiln-theme
              {{on 'click' (press 'theme')}}
            >T</button>
          </div>
        </nav>
      </template>,
    )
    const sidebar = new SidebarHarness(ember())

    await sidebar.mark.should.equal('K')
    await sidebar.account.should.equal('joegaudet')
    await sidebar.trackerState.should.equal('HAR · Synced')
    await sidebar.tree.should.eql(['Plan b #3, 1 ready', '#18 Show the plan, Checks run'])
    await sidebar.currentStack.should.equal('Plan b #3, 1 ready')
    await sidebar.currentPr.should.equal('#18 Show the plan, Checks run')
    await sidebar.foot.should.equal('J joegaudet Updated 9:02 AM Settings T')
    await sidebar.themeLabel.should.equal('Use the dark theme')
    await a11yAuditChecked()
    await sidebar.openAccount()
    await sidebar.openSearch()
    await sidebar.openStack('a/b', 'Stack #3')
    await sidebar.openPr(18)
    await sidebar.openSettings()
    await sidebar.toggleTheme()
    await value(() => pressed).should.eql(['account', 'search', 'stack', 'pr', 'settings', 'theme'])
  })
  test('SearchHarness types the words, reads the results and the empty text', async function () {
    let words = ''
    const typed = (event: Event) => (words = (event.target as HTMLInputElement).value)
    await render(
      <template>
        <div data-test-kiln-search-dialog style='color: #111; background: #fff'>
          <label for='q'>Search</label>
          <input id='q' {{on 'input' typed}} />
          <a href='#/pr/a/b/1/conversation' data-test-kiln-search-result>#1 One a/b</a>
          <p data-test-kiln-search-empty>No pull request or plan matches.</p>
        </div>
      </template>,
    )
    const search = new SearchHarness(ember())

    await search.search('one')
    await value(() => words).should.equal('one')
    await search.results.should.eql(['#1 One a/b'])
    await search.empty.should.equal('No pull request or plan matches.')
    await a11yAuditChecked()
  })

  test('StickPlansHarness reads an empty text when the page has plans', async function () {
    await render(
      <template>
        <div data-test-kiln-stick-plans style='color: #111; background: #fff'>
          <a href='#/stick/a/b/c' data-test-kiln-stick-plan>
            Lattice plan joegaudet/ember-lattice · 2 work items
          </a>
        </div>
      </template>,
    )
    const plans = new StickPlansHarness(ember())

    await plans.plans.should.eql(['Lattice plan joegaudet/ember-lattice · 2 work items'])
    await plans.empty.should.equal('')
    await a11yAuditChecked()
  })

  test('StoryStickHarness reads only the checked radios as the choices', async function () {
    await render(
      <template>
        <div data-test-kiln-stick style='color: #111; background: #fff'>
          <div role='radiogroup' aria-label='Place the bars'>
            <button type='button' role='radio' aria-checked='false'>By blockers only</button>
            <button type='button' role='radio' aria-checked='true'>
              One bar at a time in each lane
            </button>
          </div>
          <div role='radiogroup' aria-label='Show'>
            <button type='button' role='radio' aria-checked='true'>What is left</button>
          </div>
        </div>
      </template>,
    )

    await new StoryStickHarness(ember()).choices.should.eql([
      'One bar at a time in each lane',
      'What is left',
    ])
    await a11yAuditChecked()
  })

  test('PolishHarness reads the word, the accessible name and the value of the polish signal (FR-14)', async function () {
    await render(
      <template>
        <span data-test-kiln-polish data-value='due' style='color: #111; background: #fff'><span
            data-test-kiln-polish-word
          >Polish 74, due</span><span>, 1 round</span></span>
      </template>,
    )

    const polish = new PolishHarness(ember())
    await polish.word.should.equal('Polish 74, due')
    await polish.name.should.equal('Polish 74, due, 1 round')
    await polish.value.should.equal('due')
    await a11yAuditChecked()
  })

  test('PolishTabHarness reads the rounds, the detail, the findings, the links and the hint (FR-16, FR-24)', async function () {
    await render(
      <template>
        <section data-test-kiln-polish-tab style='color: #111; background: #fff'>
          <p data-test-kiln-insight-hint>Coder insights: a group.
            <a href='https://github.com/o/r/pull/9' data-test-kiln-insight-hint-link>Group</a></p>
          <div role='tablist' aria-label='Rounds'>
            <button type='button' role='tab' aria-selected='true' data-test-kiln-round>
              <span data-test-kiln-round-name>Round 2</span>
              72 → 81</button>
            <button type='button' role='tab' aria-selected='false' data-test-kiln-round>
              <span data-test-kiln-round-name>Round 1</span>
              64 → 72</button>
          </div>
          <p data-test-kiln-polish-summary>2 rounds · posted by kiln[bot]</p>
          <p data-test-kiln-polish-start>Start: health 64, before round 1.</p>
          <span data-test-kiln-round-tally>1 · 0 · 1</span>
          <p data-test-kiln-round-report-note>The report is in docs/quality/a.</p>
          <h2 data-test-kiln-round-heading>Round 2 of 2</h2>
          <p>Health <strong data-test-kiln-round-health>72 → 81</strong></p>
          <p data-test-kiln-round-gates>Gates <b>2 ran</b> pnpm lint · pnpm test</p>
          <ul aria-label='Findings'>
            <li data-test-kiln-finding>Nit · code-quality · Fixed The name is short.
              <a href='/files?file=a.ts' data-test-kiln-finding-diff>Show in the diff</a></li>
          </ul>
          <div data-test-kiln-round-review><p>The round fixed 2 findings.</p></div>
          <a href='https://claude.ai/artifact/R2' data-test-kiln-round-report>Open the report</a>
        </section>
      </template>,
    )

    const tab = new PolishTabHarness(ember())
    await tab.rounds.should.eql(['Round 2', 'Round 1'])
    await tab.roundCards.should.eql(['Round 2 72 → 81', 'Round 1 64 → 72'])
    await tab.summary.should.equal('2 rounds · posted by kiln[bot]')
    await tab.start.should.equal('Start: health 64, before round 1.')
    await tab.tally.should.equal('1 · 0 · 1')
    await tab.reportNote.should.equal('The report is in docs/quality/a.')
    await tab.selectedRound.should.equal('Round 2')
    await tab.heading.should.equal('Round 2 of 2')
    await tab.health.should.equal('72 → 81')
    await tab.gates.should.equal('Gates 2 ran pnpm lint · pnpm test')
    await tab.findings.should.eql([
      'Nit · code-quality · Fixed The name is short. Show in the diff',
    ])
    await tab.diffLinks.should.eql(['/files?file=a.ts'])
    await tab.markerReview.should.equal('The round fixed 2 findings.')
    await tab.reportLink.should.equal('https://claude.ai/artifact/R2')
    await tab.hint.should.equal('Coder insights: a group. Group')
    await tab.hintLink.should.equal('https://github.com/o/r/pull/9')
    await tab.empty.should.equal('')
    await a11yAuditChecked()
  })

  test('PolishTabHarness reads an empty tab: no rounds, no hint and no links (FR-16)', async function () {
    await render(
      <template>
        <section data-test-kiln-polish-tab style='color: #111; background: #fff'>
          <p data-test-kiln-polish-empty>No rounds yet.</p>
        </section>
      </template>,
    )

    const tab = new PolishTabHarness(ember())
    await tab.rounds.should.eql([])
    await tab.selectedRound.should.equal('')
    await tab.heading.should.equal('')
    await tab.hint.should.equal('')
    await tab.hintLink.should.equal(null)
    await tab.reportLink.should.equal(null)
    await tab.summary.should.equal('')
    await tab.tally.should.equal('')
    await tab.gates.should.equal('')
    await tab.reportNote.should.equal('')
    await tab.empty.should.equal('No rounds yet.')
    await a11yAuditChecked()
  })

  test('PolishReportHarness reads the chrome, the round switch and the frame of the report (FR-16)', async function () {
    await render(
      <template>
        <article data-test-kiln-polish-report style='color: #111; background: #fff'>
          <nav aria-label='Breadcrumb'><ol>
              <li data-test-kiln-polish-report-crumb><a href='/s'>Stack #5</a></li>
              <li data-test-kiln-polish-report-crumb>Polish</li>
            </ol></nav>
          <h1 data-test-kiln-polish-report-title>The polish report of round 2</h1>
          <p data-test-kiln-polish-report-where>At docs/quality/a/index.html.</p>
          <div role='group' aria-label='Round'>
            <button type='button' aria-pressed='false' data-test-kiln-polish-report-round>Round 1</button>
            <button type='button' aria-pressed='true' data-test-kiln-polish-report-round>Round 2</button>
          </div>
          <a href='https://kb.example/a/' data-test-kiln-polish-report-kb>Open in the knowledge base</a>
          <p data-test-kiln-polish-report-note>Kiln does not trust the page.</p>
          <iframe
            title='The report'
            sandbox=''
            srcdoc='<p>Report</p>'
            data-test-kiln-polish-report-frame
          ></iframe>
        </article>
      </template>,
    )

    const report = new PolishReportHarness(ember())
    await report.crumbs.should.eql(['Stack #5', 'Polish'])
    await report.title.should.equal('The polish report of round 2')
    await report.where.should.equal('At docs/quality/a/index.html.')
    await report.rounds.should.eql(['Round 1', 'Round 2'])
    await report.selectedRound.should.equal('Round 2')
    await report.knowledgeBaseLink.should.equal('https://kb.example/a/')
    await report.note.should.equal('Kiln does not trust the page.')
    await report.message.should.equal('')
    await report.frameSandbox.should.equal('')
    await report.frameDocument.should.equal('<p>Report</p>')
    await a11yAuditChecked()
  })

  test('PolishReportHarness reads the message and no frame when Kiln cannot show the report (FR-16)', async function () {
    await render(
      <template>
        <article data-test-kiln-polish-report style='color: #111; background: #fff'>
          <p data-test-kiln-polish-report-message>#144 has no polish round 9.</p>
        </article>
      </template>,
    )

    const report = new PolishReportHarness(ember())
    await report.message.should.equal('#144 has no polish round 9.')
    await report.rounds.should.eql([])
    await report.selectedRound.should.equal('')
    await report.knowledgeBaseLink.should.equal(null)
    await report.frameSandbox.should.equal(null)
    await report.frameDocument.should.equal(null)
    await a11yAuditChecked()
  })

  test('StackPageHarness reads the crumbs, the chips, the tiles and notes, the plan panel and the columns (FR-17, FR-18)', async function () {
    await render(
      <template>
        <div data-test-kiln-stack-page style='color: #111; background: #fff'>
          <div data-test-kiln-stack-main style='block-size: 40px'>
            <ol aria-label='Crumbs'>
              <li data-test-kiln-stack-crumb>Stacks</li>
              <li data-test-kiln-stack-crumb>Stack #5</li>
            </ol>
            <p data-test-kiln-stack-overline>Stack #5 · 4 pull requests</p>
            <h1 data-test-kiln-stack-title>Playwright driver</h1>
            <span data-test-kiln-stack-chip>HAR-58</span>
            <p><span data-test-kiln-stack-tile-name>Plan</span>
              <b data-test-kiln-stack-tile-value>1 to 3 weeks</b>
              <span data-test-kiln-stack-tile-note>15 of 18 days are left.</span></p>
            <span data-test-kiln-pr-number>#141</span>
            <p data-test-kiln-pr-head><span>Ready to merge</span>
              <span>11 checks</span></p>
            <p data-test-kiln-rail-foot><code>main</code> at <code>3e9f0c2</code> · no restack</p>
          </div>
          <aside data-test-kiln-stack-plan aria-label='Plan'>
            <div role='img' aria-label='Work items: 1 ready' data-test-kiln-stack-progress></div>
            <p data-test-kiln-plan-item>WI-1 The runner #141 Ready</p>
            <p data-test-kiln-plan-req data-state='ready'>FR-1</p>
            <p data-test-kiln-plan-req data-state='none'>FR-8</p>
            <p data-test-kiln-plan-coverage>1 of 2 covered</p>
            <p data-test-kiln-plan-decision>DEC-2 The runner owns the browser. #141</p>
          </aside>
        </div>
      </template>,
    )

    const page = new StackPageHarness(ember())
    await page.crumbs.should.equal('Stacks › Stack #5')
    await page.title.should.equal('Playwright driver')
    await page.overline.should.equal('Stack #5 · 4 pull requests')
    await page.chips.should.eql(['HAR-58'])
    await page.tiles.should.eql(['Plan 1 to 3 weeks'])
    await page.notes.should.eql(['15 of 18 days are left.'])
    await page.prs.should.eql(['#141'])
    await page.heads.should.eql(['Ready to merge 11 checks'])
    await page.railFoot.should.equal('main at 3e9f0c2 · no restack')
    await page.hasPlanPanel.should.equal(true)
    await page.progress.should.equal('Work items: 1 ready')
    await page.workItems.should.eql(['WI-1 The runner #141 Ready'])
    await page.requirements.should.eql(['FR-1 ready', 'FR-8 none'])
    await page.coverage.should.equal('1 of 2 covered')
    await page.decisions.should.eql(['DEC-2 The runner owns the browser. #141'])
    await page.planMessage.should.equal('')
    await page.columns.should.equal(1)
    await a11yAuditChecked()
  })

  test('PlanPageHarness reads the title, each work item card with its lines and ladder, one card by ID, the requirements, the polish ladders, the decisions and the messages (FR-19)', async function () {
    await render(
      <template>
        <article data-test-kiln-plan-page style='color: #111; background: #fff'>
          <h1 data-test-kiln-plan-page-title>Notebook export jobs</h1>
          <ul>
            <li data-test-kiln-plan-page-item>
              <h2 data-test-kiln-plan-page-item-title>WI-1 The export job</h2>
              <a href='#/pr/a/b/401/conversation' data-test-kiln-pr-title><span
                  data-test-kiln-pr-number
                >#401</span>
                The export job</a>
              <p data-test-kiln-plan-page-pr-line>#401 Ready to merge</p>
              <button type='button' data-test-kiln-plan-page-ladder-line><span
                  data-test-kiln-plan-page-ladder-text
                >86 after 2 rounds</span></button>
              <div data-test-kiln-ladder-strip>Polish ladder</div>
            </li>
            <li data-test-kiln-plan-page-item>
              <h2 data-test-kiln-plan-page-item-title>WI-2 The job queue</h2>
              <p data-test-kiln-plan-page-no-pr>No pull request</p>
            </li>
          </ul>
          <p data-test-kiln-plan-page-prd-message>The PRD page is too large to read.</p>
          <LatticeGrid @data={{REQS}} @label='Requirements' @rowHeight='auto' as |g|>
            <g.Column @id='id' @label='ID' @size={{80}} />
            <g.Column @id='title' @label='Requirement' @size={{160}} />
            <g.Column @id='items' @label='Work item' @size={{100}} />
            <g.Column @id='prs' @label='Pull request' @size={{100}} />
          </LatticeGrid>
          <ul>
            <li data-test-kiln-plan-page-polish-row>
              <p data-test-kiln-plan-page-polish-name>WI-1 The export job</p>
              <p data-test-kiln-plan-page-polish-about>#401 · Up to date at 7d20b1e</p>
              <p data-test-kiln-plan-page-polish-health>71 → 86 +15 None open</p>
            </li>
          </ul>
          <p data-test-kiln-plan-page-decision><b>DEC-1</b> One queue</p>
        </article>
      </template>,
    )

    const page = new PlanPageHarness(ember())
    await page.title.should.equal('Notebook export jobs')
    await page.items.should.eql([
      { title: 'WI-1 The export job', prs: ['#401'], ladders: 1 },
      { title: 'WI-2 The job queue', prs: [], ladders: 0 },
    ])
    const item = await page.item('WI-2')
    await item.empty.should.equal('No pull request')
    const first = await page.item('WI-1')
    await first.empty.should.equal('')
    await first.lines.should.eql(['#401 Ready to merge'])
    await first.ladderLines.should.eql(['86 after 2 rounds'])
    await first.strips.should.equal(1)
    await first.openLadder()
    await page.polishLadders.should.eql([
      {
        name: 'WI-1 The export job',
        about: '#401 · Up to date at 7d20b1e',
        health: '71 → 86 +15 None open',
      },
    ])
    await page.message.should.equal('')
    await page.requirements.should.eql(['FR-1 The job WI-1 #401'])
    await page.decisions.should.eql(['DEC-1 One queue'])
    await page.prdMessage.should.equal('The PRD page is too large to read.')
    await a11yAuditChecked()
  })

  test('PlanPageHarness reads the meta line, the sections, the estimates, the forecast, the runs, the chances and the driver (FR-19)', async function () {
    await render(
      <template>
        <article data-test-kiln-plan-page style='color: #111; background: #fff'>
          <p data-test-kiln-plan-page-meta>9 FRs · 3 NFRs · epic HAR-58</p>
          <nav aria-label='On this page'>
            <a href='#forecast' data-test-kiln-plan-page-section-link>Forecast</a>
            <a href='#work' data-test-kiln-plan-page-section-link>Work items</a>
          </nav>
          <h2 data-test-kiln-plan-forecast-title>What is left lands in 1 to 3 weeks.</h2>
          <p data-test-kiln-plan-forecast-note>2,000 seeded runs.</p>
          <p data-test-kiln-plan-forecast-note>22 of 28 inside.</p>
          <span data-test-kiln-plan-runs-mark>P10 13</span>
          <span data-test-kiln-plan-runs-bin></span>
          <span data-test-kiln-plan-runs-bin></span>
          <p data-test-kiln-plan-chance>Within 1 week 9%</p>
          <p data-test-kiln-plan-driver>WI-3 sets the span.</p>
          <p data-test-kiln-plan-page-item-points>3 to 13 days, likely 5</p>
        </article>
      </template>,
    )

    const page = new PlanPageHarness(ember())
    await page.meta.should.equal('9 FRs · 3 NFRs · epic HAR-58')
    await page.sections.should.eql(['Forecast', 'Work items'])
    await page.forecast.should.equal('What is left lands in 1 to 3 weeks.')
    await page.forecastNotes.should.eql(['2,000 seeded runs.', '22 of 28 inside.'])
    await page.runMarks.should.eql(['P10 13'])
    await page.runBins.should.equal(2)
    await page.chances.should.eql(['Within 1 week 9%'])
    await page.driver.should.equal('WI-3 sets the span.')
    await page.points.should.eql(['3 to 13 days, likely 5'])
    await a11yAuditChecked()
  })

  test('PlanPageHarness reads an empty forecast and an empty driver when the page has none (FR-19)', async function () {
    await render(
      <template>
        <article data-test-kiln-plan-page style='color: #111; background: #fff'>
          <h1 data-test-kiln-plan-page-title>Lattice plan</h1>
        </article>
      </template>,
    )

    const page = new PlanPageHarness(ember())
    await page.forecast.should.equal('')
    await page.driver.should.equal('')
    await page.chances.should.eql([])
    await a11yAuditChecked()
  })

  test('StickInspectorHarness reads the head, the estimates, the lines, the blockers and the plan end of the selected bar', async function () {
    await render(
      <template>
        <div data-test-kiln-stick-why style='color: #111; background: #fff'>
          <span data-test-kiln-stick-place>WI-7 · Data and UI</span>
          <h2 data-test-kiln-stick-name>Grid API for the chrome</h2>
          <span data-test-kiln-stick-state>To do</span>
          <span data-test-kiln-stick-estimate><b>3</b> optimistic</span>
          <span data-test-kiln-stick-estimate><b>5</b> likely</span>
          <p data-test-kiln-stick-line>It starts at 8 days, after WI-4 (Engine options).</p>
          <span data-test-kiln-stick-blocked-by>WI-4</span>
          <span data-test-kiln-stick-blocks>WI-9, WI-10</span>
          <p data-test-kiln-stick-plan-ends>Between 30 and 53 days, median 38.</p>
          <a href='https://linear.app/workbench/issue/HAR-62' data-test-kiln-stick-issue>Open HAR-62</a>
        </div>
      </template>,
    )

    const panel = new StickInspectorHarness(ember())
    await panel.place.should.equal('WI-7 · Data and UI')
    await panel.name.should.equal('Grid API for the chrome')
    await panel.state.should.equal('To do')
    await panel.estimates.should.eql(['3 optimistic', '5 likely'])
    await panel.lines.should.eql(['It starts at 8 days, after WI-4 (Engine options).'])
    await panel.blockedBy.should.equal('WI-4')
    await panel.blocks.should.equal('WI-9, WI-10')
    await panel.planEnds.should.equal('Between 30 and 53 days, median 38.')
    await panel.issueLink.should.equal('Open HAR-62')
    await a11yAuditChecked()
  })

  test('StickInspectorHarness reads an empty issue link when the panel has none', async function () {
    await render(
      <template>
        <div data-test-kiln-stick-why style='color: #111; background: #fff'>
          <p>Select a bar</p>
        </div>
      </template>,
    )

    await new StickInspectorHarness(ember()).issueLink.should.equal('')
    await a11yAuditChecked()
  })

  test('LadderStripHarness reads the rounds, the status, the bars, the health, the open count and the action (FR-14, FR-15)', async function () {
    await render(
      <template>
        <div data-test-kiln-ladder-strip style='color: #111; background: #fff'>
          <span data-test-kiln-ladder-rounds>1 round</span>
          <span data-test-kiln-ladder-status>Stale: 2 commits after round 1</span>
          <ol aria-label='Rounds of #142'>
            <li data-test-kiln-rung><b>8.4</b> <span>Round 1</span> <span>1 open</span></li>
            <li data-test-kiln-rung data-test-kiln-ladder-due><b>?</b>
              <span>Round 2</span>
              <span>Due</span></li>
          </ol>
          <span data-test-kiln-ladder-health>Health <b>7.9 → 8.4</b> +0.5</span>
          <span data-test-kiln-ladder-open>1 open</span>
          <button type='button' data-test-kiln-ladder-action>Run round 2</button>
        </div>
      </template>,
    )

    const strip = new LadderStripHarness(ember())
    await strip.summary.should.eql({
      rounds: '1 round',
      status: 'Stale: 2 commits after round 1',
      bars: ['8.4 Round 1 1 open', '? Round 2 Due'],
      health: 'Health 7.9 → 8.4 +0.5',
      open: '1 open',
      action: 'Run round 2',
    })
    await strip.due.should.equal(true)
    await a11yAuditChecked()
  })

  test('the card reads its header, its rail foot, its ladder strip, its no-rounds box, and the signals with flat white space (FR-14)', async function () {
    await render(
      <template>
        <div data-test-kiln-stack-list style='color: #111; background: #fff'>
          <div data-test-kiln-stack-card>
            <ul>
              <li data-test-kiln-pr>
                <span data-test-kiln-pr-number>#141</span>
                <span data-test-kiln-signal>Approved</span>
                <p data-test-kiln-pr-head><span>Ready to merge</span>
                  <span>11 checks</span></p>
                <span data-test-kiln-covers>covers FR-1</span>
                <div data-test-kiln-ladder-strip>
                  <span data-test-kiln-ladder-rounds>2 rounds</span>
                  <span data-test-kiln-ladder-status>Up to date at 7d20b1e</span>
                  <ol aria-label='Rounds of #141'>
                    <li data-test-kiln-rung>8.0 Round 1 1 open</li>
                    <li data-test-kiln-rung>8.6 Round 2 None open</li>
                  </ol>
                  <span data-test-kiln-ladder-health>Health 7.1 → 8.6 +1.5</span>
                  <span data-test-kiln-ladder-open>0 open</span>
                  <a href='#/pr' data-test-kiln-ladder-action>Open the ladder</a>
                </div>
              </li>
              <li data-test-kiln-pr>
                <span data-test-kiln-pr-number>#145</span>
                <span data-test-kiln-signal>Draft</span>
                <div data-test-kiln-ladder-empty>
                  <span data-test-kiln-ladder-empty-text>No rounds yet. Run polish-once on
                    <code>feat/playwright-fixtures</code>
                    to start the ladder.</span>
                  <button type='button' data-test-kiln-ladder-copy>Copy the command</button>
                </div>
              </li>
            </ul>
            <p data-test-kiln-rail-foot><code>main</code> at <code>3e9f0c2</code></p>
          </div>
        </div>
      </template>,
    )

    const cards = new StackListHarness(ember()).cards
    await cards.head(141).should.equal('Ready to merge 11 checks')
    await cards.head(145).should.equal('')
    await cards.railFoot.should.equal('main at 3e9f0c2')
    await cards.ladder(141).should.eql({
      rounds: '2 rounds',
      status: 'Up to date at 7d20b1e',
      bars: ['8.0 Round 1 1 open', '8.6 Round 2 None open'],
      health: 'Health 7.1 → 8.6 +1.5',
      open: '0 open',
      action: 'Open the ladder',
    })
    await cards.ladder(145).should.equal(null)
    await cards
      .noRounds(145)
      .should.equal(
        'No rounds yet. Run polish-once on feat/playwright-fixtures to start the ladder.',
      )
    await cards.noRounds(141).should.equal(null)
    await cards.signals(141).should.eql(['Approved'])
    await cards.covers(141).should.equal('covers FR-1')
    await cards.covers(145).should.equal('')
    await a11yAuditChecked()
  })

  test('TreeHarness reads the rows and the selected row, and StackInspectorHarness the summary (board Stacks)', async function () {
    let clicked = ''
    const click = (event: Event) => {
      clicked = (event.currentTarget as HTMLElement).textContent?.trim() ?? ''
    }
    await render(
      <template>
        <div data-test-kiln-stack-list style='color: #111; background: #fff'>
          <div data-test-kiln-tree>
            <button
              type='button'
              data-test-kiln-tree-cell
              data-selected='true'
              {{on 'click' click}}
            >Stack #12 · 4</button>
            <button type='button' data-test-kiln-tree-cell {{on 'click' click}}>4/4 Add pinning</button>
          </div>
        </div>
        <aside
          aria-label='Inspector'
          data-test-kiln-stack-inspector
          style='color: #111; background: #fff'
        >
          <h2><span data-test-kiln-stack-inspector-title>Lattice plan</span>
            <span data-test-kiln-stack-inspector-place>#12</span></h2>
          <ol>
            <li><a href='#/229' data-test-kiln-drawing-box style='color: #111'>#229
                <span>Checks fail</span></a></li>
          </ol>
          <p data-test-kiln-drawing-base><code>main</code></p>
          <button type='button' data-test-kiln-stack-merge {{on 'click' click}}>Merge #224</button>
          <p data-test-kiln-stack-inspector-next>Merge #224.</p>
          <p data-test-kiln-stack-inspector-plan><a
              href='#/plan'
              data-test-kiln-stack-inspector-plan-link
            >Lattice plan</a>
            · WI-7</p>
        </aside>
      </template>,
    )

    const tree = new TreeHarness(ember())
    await tree.rows.should.eql(['Stack #12 · 4', '4/4 Add pinning'])
    await tree.selectedRow.should.equal('Stack #12 · 4')
    await tree.select('4/4')
    await value(() => clicked).should.equal('4/4 Add pinning')
    await new StackListHarness(ember()).hasViewSwitch.should.equal(false)
    const inspector = new StackInspectorHarness(ember())
    await inspector.title.should.equal('Lattice plan')
    await inspector.place.should.equal('#12')
    await inspector.drawing.should.eql(['#229 Checks fail'])
    await inspector.drawingBase.should.equal('main')
    await inspector.mergeLabel.should.equal('Merge #224')
    await inspector.merge()
    await value(() => clicked).should.equal('Merge #224')
    await inspector.nextStep.should.equal('Merge #224.')
    await inspector.plan.should.equal('Lattice plan · WI-7')
    await a11yAuditChecked()
  })

  // The new reads of the app polish: the rows, the rail and the looks of the signals.
  test('TreeHarness reads the size of each row, the rail and the look of each signal', async function () {
    await render(
      <template>
        <div data-test-kiln-tree style='height: 60px; color: #111; background: #fff'>
          <div class='lt-row' style='height: 53px'>
            <span data-test-kiln-rail data-node='ready'></span>
            <span style='display: block; width: 200px'><a
                href='#/pr'
                data-test-kiln-pr-title
                style='display: block; height: 20px; color: #111'
              >Add pinning</a></span>
            <span class='kiln-signal' style='color: rgb(1, 2, 3); font-weight: 500'>Checks fail</span>
          </div>
          <div class='lt-row' style='height: 53px'><a
              href='#/pr'
              data-test-kiln-pr-title
              style='color: #111'
            >Under the edge</a></div>
        </div>
      </template>,
    )
    const tree = new TreeHarness(ember())

    await value(async () => (await tree.rowSizes())[0]).should.eql({
      height: 53,
      title: 200,
      lines: 1,
    })
    await value(() => tree.wholeRows()).should.equal(1)
    await value(() => tree.rail()).should.eql(['ready'])
    await value(() => tree.signalLooks()).should.eql({ 'Checks fail': 'rgb(1, 2, 3) 500' })
    await a11yAuditChecked()
  })

  test('PrFrameHarness reads the signal pills of the header and the crumbs of the toolbar (board Main)', async function () {
    await render(
      <template>
        <section data-test-kiln-pr-frame style='color: #111; background: #fff'>
          <nav aria-label='Breadcrumb'>
            <ol>
              <li data-test-kiln-pr-crumb><a href='#/'>harnessed</a></li>
              <li data-test-kiln-pr-crumb><a href='#/stack/o/r/5'>Stack #5</a></li>
              <li data-test-kiln-pr-crumb><span aria-current='page'>#144 Add</span></li>
            </ol>
            <span data-test-kiln-pr-frame-position>3 of 4</span>
          </nav>
          <ul data-test-kiln-pr-frame-signals>
            <li data-test-kiln-signal>Ready</li>
            <li data-test-kiln-signal data-test-kiln-polish data-value='ok'><span
                data-test-kiln-polish-word
              >Polish 81</span>, 2 rounds</li>
          </ul>
        </section>
      </template>,
    )

    const frame = new PrFrameHarness(ember())
    await frame.crumbs.should.eql(['harnessed', 'Stack #5', '#144 Add'])
    await frame.position.should.equal('3 of 4')
    await frame.signals.should.eql(['Ready', 'Polish 81, 2 rounds'])
    await frame.polish.word.should.equal('Polish 81')
    await a11yAuditChecked()
  })

  test('PrInspectorHarness reads the tabs, the plan rows, the merge line and the details', async function () {
    await render(
      <template>
        <aside
          aria-label='Inspector'
          data-test-kiln-pr-inspector
          style='color: #111; background: #fff'
        >
          <div role='tablist' aria-label='Inspector'>
            <button
              type='button'
              role='tab'
              aria-selected='true'
              data-test-kiln-pr-inspector-tab
            >Plan</button>
            <button
              type='button'
              role='tab'
              aria-selected='false'
              data-test-kiln-pr-inspector-tab
            >Review</button>
          </div>
          <dl>
            <dt data-test-kiln-links-term>Covers</dt>
            <dd data-test-kiln-links-value>FR-3, NFR-1</dd>
            <dt data-test-kiln-pr-detail-term>Labels</dt>
            <dd data-test-kiln-pr-detail-value><span data-test-kiln-pr-label>virtual</span></dd>
          </dl>
          <p data-test-kiln-pr-inspector-merge><b>Ready to merge: #224.</b>
            1 to do: review #229.</p>
        </aside>
      </template>,
    )

    const inspector = new PrInspectorHarness(ember())
    await inspector.tabs.should.eql(['Plan', 'Review'])
    await inspector.selectedTab.should.equal('Plan')
    await inspector.plan.should.eql([['Covers', 'FR-3, NFR-1']])
    await inspector.details.should.eql([['Labels', 'virtual']])
    await inspector.labels.should.eql(['virtual'])
    await inspector.mergeLine.should.equal('Ready to merge: #224. 1 to do: review #229.')
    await inspector.gap.should.equal('')
    await a11yAuditChecked()
  })

  test('PlanImportHarness reads an off button, the message, and no report', async function () {
    await render(
      <template>
        <div data-test-kiln-stick style='color: #111; background: #fff'>
          <div data-test-kiln-plan-import>
            <button type='button' disabled data-test-kiln-plan-import-button>
              Import into KLN
            </button>
            <p data-test-kiln-plan-import-message>This plan files its issues in the Kiln team LAT.</p>
          </div>
        </div>
      </template>,
    )

    const page = new PlanImportHarness(ember())
    await page.present.should.equal(true)
    await page.button.should.equal('Import into KLN')
    await page.canImport.should.equal(false)
    await page.message.should.equal('This plan files its issues in the Kiln team LAT.')
    await page.report.should.eql([])
    await a11yAuditChecked()
  })

  test('IssueStickHarness reads the empty texts: no stick, no critical line, no error', async function () {
    await render(
      <template>
        <section data-test-kiln-issue-stick style='color: #111; background: #fff'>
          <p data-test-kiln-issue-stick-eyebrow>Project · HAR</p>
          <h1 data-test-kiln-issue-stick-title>Nothing</h1>
          <div data-test-kiln-issue-stick-empty>
            <p>No issue to place</p>
            <p>HAR has no open issue in Nothing.</p>
          </div>
        </section>
      </template>,
    )

    const page = new IssueStickHarness(ember())
    await page.eyebrow.should.equal('Project · HAR')
    await page.title.should.equal('Nothing')
    await page.empty.should.equal('No issue to place HAR has no open issue in Nothing.')
    await page.critical.should.equal('')
    await page.error.should.equal('')
    await page.forecast.should.eql([])
    await page.chances.should.eql([])
    await a11yAuditChecked()
  })

  test('PrFrameHarness reads the eyebrow of the head and the documents', async function () {
    let opened = ''
    const open = (event: Event) => {
      event.preventDefault()
      opened = (event.target as HTMLElement).textContent ?? ''
    }
    await render(
      <template>
        <section data-test-kiln-pr-frame style='color: #111; background: #fff'>
          <p data-test-kiln-pr-frame-overline>Pull request · a/b</p>
          <ul>
            <li data-test-kiln-document><span>Polish reports</span>
              <a href='#/pr/a/b/1/polish/1' data-test-kiln-document-link {{on 'click' open}}>Round 1</a>
              <code>docs/quality/x/index.html</code></li>
          </ul>
        </section>
      </template>,
    )
    const frame = new PrFrameHarness(ember())

    await frame.overline.should.equal('Pull request · a/b')
    await frame.documents.should.eql(['Polish reports Round 1 docs/quality/x/index.html'])
    await frame.openDocument('Round 1')
    await value(() => opened).should.equal('Round 1')
    await a11yAuditChecked()
  })

  test('StackPageHarness reads the actions, the mark of the rail, the PRD status and the view switch', async function () {
    await render(
      <template>
        <div data-test-kiln-stack-page style='color: #111; background: #fff'>
          <button type='button' data-test-kiln-stack-action>Refresh</button>
          <button type='button' data-test-kiln-stack-action data-test-kiln-stack-merge>Merge #1</button>
          <span data-test-kiln-pos>2/2</span>
          <span data-test-kiln-pos data-current='true'>1/2</span>
          {{! The plan is in the inspector (TP-10): the harness finds it outside the page. }}
          <div data-test-kiln-stack-plan>
            <span data-test-kiln-stack-prd-status>Approved</span>
            <p data-test-kiln-stack-prd-source>From
              <code>a.html</code>. Joe · updated 2026-12-03.</p>
          </div>
          <div role='radiogroup' aria-label='View'>
            <button type='button' role='radio' aria-checked='true'>Ladders</button>
            <button type='button' role='radio' aria-checked='false'>Tree</button>
          </div>
          <section data-test-kiln-stack-main data-view='ladders'></section>
        </div>
      </template>,
    )
    const page = new StackPageHarness(ember())

    await page.actions.should.eql(['Refresh', 'Merge #1'])
    await page.mergeUrl.should.equal('')
    await page.current.should.equal('1/2')
    await page.prdStatus.should.equal('Approved')
    await page.prdSource.should.equal('From a.html. Joe · updated 2026-12-03.')
    await page.views.should.eql(['Ladders', 'Tree'])
    await page.view.should.equal('Ladders')
    await page.shown.should.equal('ladders')
    await a11yAuditChecked()
  })

  test('PlanPageHarness reads the crumbs, the overline and the intro of the head', async function () {
    await render(
      <template>
        <article data-test-kiln-plan-page style='color: #111; background: #fff'>
          <nav aria-label='Breadcrumb'>
            <ol>
              <li data-test-kiln-plan-page-crumb><a href='#/plans'>Plans</a></li>
              <li data-test-kiln-plan-page-crumb>a/b</li>
              <li data-test-kiln-plan-page-crumb>Plan</li>
            </ol>
          </nav>
          <p data-test-kiln-plan-page-overline>Product requirements
            <span>Approved</span>
            Joe Gaudet · updated 2026-12-03</p>
          <p data-test-kiln-plan-page-intro>The plan of Stack #5.</p>
        </article>
      </template>,
    )
    const page = new PlanPageHarness(ember())

    await page.crumbs.should.equal('Plans › a/b › Plan')
    await page.overline.should.equal(
      'Product requirements Approved Joe Gaudet · updated 2026-12-03',
    )
    await page.intro.should.equal('The plan of Stack #5.')
    await a11yAuditChecked()
  })

  test('CyclesHarness reads the tabs of the Insights area and the tab of the page', async function () {
    await render(
      <template>
        <section data-test-kiln-cycles style='color: #111; background: #fff'>
          <nav aria-label='Insights'>
            <a href='#/insights/cycles' aria-current='page' data-test-kiln-insights-tab>Feature
              cycles</a>
            <a href='#/repo/a/b/insights' data-test-kiln-insights-tab>Coder insights
              <span>4</span></a>
          </nav>
        </section>
      </template>,
    )
    const page = new CyclesHarness(ember())

    await page.tabs.should.eql(['Feature cycles', 'Coder insights 4'])
    await page.currentTab.should.equal('Feature cycles')
    await a11yAuditChecked()
  })

  test('CyclesHarness reads the summary of each chart, and empty texts', async function () {
    await render(
      <template>
        <section data-test-kiln-cycles style='color: #111; background: #fff'>
          <div role='img' aria-label='Days to Live in 2,000 runs' data-test-kiln-cycles-runs></div>
          <div role='img' aria-label='The cycles of the last 12' data-test-kiln-cycles-chart></div>
          <p data-test-kiln-cycles-no-flag><code>runner.cache</code>
            has no flag.</p>
        </section>
      </template>,
    )
    const page = new CyclesHarness(ember())

    await page.runs.should.equal('Days to Live in 2,000 runs')
    await page.chart.should.equal('The cycles of the last 12')
    await page.noFlag.should.equal('runner.cache has no flag.')
    await page.empty.should.equal('')
    await page.headline.should.equal('')
    await a11yAuditChecked()
  })

  test('FlagInspectorHarness reads the head, the steps, the controls, the note and the link', async function () {
    await render(
      <template>
        <div data-test-kiln-operate-inspector style='color: #111; background: #fff'>
          <span data-test-kiln-operate-inspector-head>Benchdog · production</span>
          <h2 data-test-kiln-operate-flag-name>driver.playwright</h2>
          <span data-test-kiln-operate-flag-state>Rolling out</span>
          <span data-test-kiln-operate-who>25% of actors</span>
          <span data-test-kiln-operate-issue>HAR-62 The Playwright driver</span>
          <ol aria-label='The rollout'>
            <li data-test-kiln-operate-step data-state='done'>5%</li>
            <li data-test-kiln-operate-step data-state='halted'>Halted at 25%</li>
          </ol>
          <p data-test-kiln-operate-guards>The guards halt the rollout.</p>
          <button type='button' data-test-kiln-operate-restart>Start again at 5%</button>
          <p data-test-kiln-operate-note>Waffle keeps no history.</p>
          <a href='https://example.com/admin/waffle/flag/' data-test-kiln-operate-provider-link>Open
            in Django admin</a>
        </div>
      </template>,
    )
    const inspector = new FlagInspectorHarness(ember())

    await inspector.head.should.equal('Benchdog · production')
    await inspector.flag.should.equal('driver.playwright')
    await inspector.state.should.equal('Rolling out')
    await inspector.who.should.equal('25% of actors')
    await inspector.issue.should.equal('HAR-62 The Playwright driver')
    await inspector.steps.should.eql(['5% (done)', 'Halted at 25% (halted)'])
    await inspector.guards.should.equal('The guards halt the rollout.')
    await inspector.controls.should.eql(['Start again at 5%'])
    await inspector.note.should.equal('Waffle keeps no history.')
    await inspector.providerLink.should.equal(
      'Open in Django admin https://example.com/admin/waffle/flag/',
    )
    await inspector.notProduction.should.equal('')
    await a11yAuditChecked()
  })

  test('OperateHarness reads the flags, the selected flag, the counts and an empty eyebrow', async function () {
    await render(
      <template>
        <section data-test-kiln-operate style='color: #111; background: #fff'>
          <span data-test-kiln-operate-flag-key data-selected='true'>driver.playwright</span>
          <span data-test-kiln-operate-flag-key data-selected='false'>runner.split</span>
          <span data-test-kiln-operate-filed-count>1 open</span>
          <ul aria-label='Filed'>
            <li data-test-kiln-operate-filed><span>OPS-4</span>
              <span>Remove the flag</span></li>
          </ul>
        </section>
      </template>,
    )
    const page = new OperateHarness(ember())

    await page.flags.should.eql(['driver.playwright', 'runner.split'])
    await page.selectedFlag.should.equal('driver.playwright')
    await page.eyebrow.should.equal('')
    await page.filedCount.should.equal('1 open')
    await page.filed.should.eql(['OPS-4 Remove the flag'])
    await a11yAuditChecked()
  })

  test('IssuesHarness reads the rows, the groups and the empty texts of the issues', async function () {
    await render(
      <template>
        <section data-test-kiln-issues style='color: #111; background: #fff'>
          <span data-test-kiln-issues-title>HAR · Harnessed</span>
          <h2 data-test-kiln-issues-group>Todo <span>1 · likely 2 days</span></h2>
          <div data-test-kiln-issue-row>
            <span>!</span>
            <span>Medium</span>
            <span>HAR-64</span>
            <span>The guide</span></div>
        </section>
      </template>,
    )

    const page = new IssuesHarness(ember())
    await page.title.should.equal('HAR · Harnessed')
    await page.groups.should.eql(['Todo 1 · likely 2 days'])
    await page.rows.should.eql(['! Medium HAR-64 The guide'])
    await page.offline.should.equal('')
    await page.error.should.equal('')
    await page.empty.should.equal('')
    await a11yAuditChecked()
  })

  test('IssuesHarness reads the note of a Linear-backed team, and an empty text with none (WI-24)', async function () {
    await render(
      <template>
        <section data-test-kiln-issues style='color: #111; background: #fff'>
          <div data-test-kiln-issues-linear>Linear backs this team <p>Edits go to Linear.</p></div>
        </section>
      </template>,
    )

    await new IssuesHarness(ember()).linear.should.equal(
      'Linear backs this team Edits go to Linear.',
    )
    await render(
      <template>
        <section data-test-kiln-issues style='color: #111; background: #fff'>No note</section>
      </template>,
    )
    await new IssuesHarness(ember()).linear.should.equal('')
    await a11yAuditChecked()
  })

  test('IssuesHarness reads the saved views and the bulk edit, and their empty texts (WI-20)', async function () {
    await render(
      <template>
        <section data-test-kiln-issues style='color: #111; background: #fff'>
          <div role='radiogroup' aria-label='View'>
            <button type='button' role='radio' aria-checked='true'>List</button>
            <button type='button' role='radio' aria-checked='false'>Sheet</button>
          </div>
          <div data-test-kiln-issues-view-tools>
            <label for='saved'>Saved view</label>
            <select id='saved'>
              <option value='' data-test-kiln-saved-view-option>All issues</option>
              <option value='v1' selected data-test-kiln-saved-view-option>Mine</option>
            </select>
          </div>
          <span data-test-kiln-issues-selected>2 issues selected</span>
        </section>
      </template>,
    )

    const page = new IssuesHarness(ember())
    await page.viewChoices.should.eql(['List', 'Sheet'])
    await page.hasViewTools.should.equal(true)
    await page.savedViews.should.eql(['All issues', 'Mine'])
    await page.savedView.should.equal('Mine')
    await page.selectedCount.should.equal('2 issues selected')
    await page.bulkReport.should.equal('')
    await a11yAuditChecked()
  })

  test('IssuesHarness finds the palette in the menu More, opens it and presses Mod+K (WI-21)', async function () {
    const keys: string[] = []
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'k') keys.push(`${event.metaKey || event.ctrlKey}+k`)
    }
    const onClick = () => keys.push('click')
    await render(
      <template>
        {{! template-lint-disable no-invalid-interactive }}
        <section data-test-kiln-issues style='color: #111; background: #fff' {{on 'keydown' onKey}}>
          <DropdownMenu @name='issues-more' as |m|>
            <Button aria-label='More' {{m.trigger}}>More</Button>
            <m.Content data-test-kiln-issues-menu>
              <m.Item @onSelect={{onClick}}>Search or run a command
                <m.Shortcut>⌘K</m.Shortcut></m.Item>
              <m.Item @onSelect={{onClick}}>Insights</m.Item>
            </m.Content>
          </DropdownMenu>
        </section>
      </template>,
    )

    const page = new IssuesHarness(ember())
    await page.hasPaletteButton.should.equal(true)
    await page.hasInsightsLink.should.equal(true)
    await page.hasPlanningLink.should.equal(false)
    await page.openPalette()
    await page.pressPaletteKey()
    await value(() => keys).should.eql(['click', 'true+k'])
    await a11yAuditChecked()
  })

  test('IssuesHarness says when the page has no menu More (WI-21)', async function () {
    await render(
      <template>
        <section data-test-kiln-issues></section>
      </template>,
    )

    await new IssuesHarness(ember()).hasPaletteButton.should.equal(false)
  })

  test('PlanningHarness reads the unread count, the empty error and opens an issue by key (WI-22)', async function () {
    const opened: string[] = []
    const open = (key: string) => () => opened.push(key)
    await render(
      <template>
        <section data-test-kiln-planning style='color: #111; background: #fff'>
          <div role='tablist'>
            <button type='button' role='tab' aria-selected='false'>Triage 1</button>
            <button type='button' role='tab' aria-selected='true'>Inbox 12</button>
          </div>
          <ul role='listbox' aria-label='Inbox'>
            <li role='option' aria-selected='false' {{on 'click' (open 'HAR-600')}}>HAR-600 Other</li>
            <li role='option' aria-selected='false' {{on 'click' (open 'HAR-60')}}>HAR-60 The runner</li>
          </ul>
        </section>
      </template>,
    )

    const page = new PlanningHarness(ember())
    await page.unread.should.equal(12)
    await page.error.should.equal('')
    await page.openIssue('HAR-60')
    await value(() => opened).should.eql(['HAR-60'])
    await a11yAuditChecked()
  })

  test('TeamSettingsHarness reads the error, and an empty note with no forms (WI-26)', async function () {
    await render(
      <template>
        <section data-test-kiln-team-settings style='color: #111; background: #fff'>
          <p data-test-kiln-settings-error>Kiln cannot read this value.</p>
        </section>
        <section data-test-kiln-issues style='color: #111; background: #fff'>Issues</section>
        <section data-test-kiln-issue-panel style='color: #111; background: #fff'>Panel</section>
      </template>,
    )

    const page = new TeamSettingsHarness(ember())
    await page.error.should.equal('Kiln cannot read this value.')
    await page.note.should.equal('')
    await page.hasForms.should.equal(false)
    await new IssuesHarness(ember()).hasSettingsLink.should.equal(false)
    await new IssuePanelHarness(ember()).hasCustomFields.should.equal(false)
    await a11yAuditChecked()
  })

  test('PlanningHarness gives 0 unread when the Inbox tab has no count (WI-22)', async function () {
    await render(
      <template>
        <section data-test-kiln-planning>
          <div role='tablist'><button
              type='button'
              role='tab'
              aria-selected='true'
            >Inbox</button></div>
        </section>
      </template>,
    )

    await new PlanningHarness(ember()).unread.should.equal(0)
  })

  test('IssuePanelHarness reads the Subscribe button, or empty with no button (WI-22)', async function () {
    await render(
      <template>
        <aside data-test-kiln-issue-panel><button type='button'>Subscribe</button></aside>
      </template>,
    )
    await new IssuePanelHarness(ember()).subscribeButton.should.equal('Subscribe')

    await render(
      <template>
        <aside data-test-kiln-issue-panel></aside>
      </template>,
    )
    await new IssuePanelHarness(ember()).subscribeButton.should.equal('')
  })

  test('IssuePanelHarness reads the estimate, the stages and the fields, and the empty texts', async function () {
    await render(
      <template>
        <section data-test-kiln-issue-panel style='color: #111; background: #fff'>
          <form data-test-kiln-edit-form data-field='Estimate' aria-label='Edit Estimate'>
            <label for='min'>Optimistic</label>
            <input id='min' value='' />
            <label for='med'>Likely</label>
            <input id='med' value='3' />
            <label for='max'>Pessimistic</label>
            <input id='max' value='8' />
          </form>
          <span data-test-kiln-issue-stage data-state='now'>In review
            <span>2 days so far</span></span>
          <dl>
            <dt data-test-kiln-issue-field-name>State</dt>
            <dd data-test-kiln-issue-field-value>In review</dd>
          </dl>
        </section>
      </template>,
    )

    const panel = new IssuePanelHarness(ember())
    await panel.estimate.should.equal('– / 3 / 8')
    await panel.stages.should.eql(['In review 2 days so far (now)'])
    await panel.fields.should.eql(['State: In review'])
    await panel.presence.should.equal('')
    await panel.waits.should.equal('')
    await panel.effect.should.equal('')
    await panel.error.should.equal('')
    await a11yAuditChecked()
  })

  test('IssuesHarness finds and opens the Insights link, or says it has none (WI-23)', async function () {
    const clicks: string[] = []
    const click = () => clicks.push('insights')
    await render(
      <template>
        <section data-test-kiln-issues style='color: #111; background: #fff'>
          <DropdownMenu @name='issues-more' as |m|>
            <Button aria-label='More' {{m.trigger}}>More</Button>
            <m.Content data-test-kiln-issues-menu>
              <m.Item @onSelect={{click}}>Insights</m.Item>
            </m.Content>
          </DropdownMenu>
        </section>
      </template>,
    )
    const page = new IssuesHarness(ember())
    await page.hasInsightsLink.should.equal(true)
    await page.openInsights()
    await value(() => clicks).should.eql(['insights'])

    await render(
      <template>
        <section data-test-kiln-issues></section>
      </template>,
    )
    await new IssuesHarness(ember()).hasInsightsLink.should.equal(false)
  })

  test('PlanningHarness opens the insights of a project (WI-23)', async function () {
    const clicks: string[] = []
    const click = (event: Event) => {
      event.preventDefault()
      clicks.push('project')
    }
    await render(
      <template>
        <section data-test-kiln-planning style='color: #111; background: #fff'>
          <a
            href='#/insights/estimates'
            data-test-kiln-project-insights
            {{on 'click' click}}
          >Insights of Reporter</a>
        </section>
      </template>,
    )
    await new PlanningHarness(ember()).openInsights()
    await value(() => clicks).should.eql(['project'])
    await a11yAuditChecked()
  })

  test('IssuePanelHarness reads the hint, or an empty text with no hint (WI-23)', async function () {
    await render(
      <template>
        <aside data-test-kiln-issue-panel><p data-test-kiln-issue-hint>Set an estimate.</p></aside>
      </template>,
    )
    await new IssuePanelHarness(ember()).hint.should.equal('Set an estimate.')

    await render(
      <template>
        <aside data-test-kiln-issue-panel></aside>
      </template>,
    )
    await new IssuePanelHarness(ember()).hint.should.equal('')
  })

  test('EstimatesHarness reads the scope, the check, the lists and chooses a scope (WI-23)', async function () {
    const picked: string[] = []
    const pick = (event: Event) => picked.push((event.target as HTMLSelectElement).value)
    await render(
      <template>
        <section data-test-kiln-estimates style='color: #111; background: #fff'>
          <span data-test-kiln-estimates-scope>Team HAR · 28 Live issues</span>
          <label for='scope'>Scope</label>
          <select id='scope' {{on 'change' pick}}>
            <option value=''>The whole team</option>
            <option value='Reporter'>Reporter</option>
          </select>
          <p data-test-kiln-estimates-check>22 of 28</p>
          <ul>
            <li data-test-kiln-estimates-project>Reporter No issues</li>
            <li data-test-kiln-estimates-cycle>Cycle 5 No issues</li>
          </ul>
          <ol><li data-test-kiln-estimates-flow>Live 28</li></ol>
        </section>
      </template>,
    )

    const page = new EstimatesHarness(ember())
    await page.scope.should.equal('Team HAR · 28 Live issues')
    await page.check.should.equal('22 of 28')
    await page.projects.should.eql(['Reporter No issues'])
    await page.cycles.should.eql(['Cycle 5 No issues'])
    await page.flow.should.eql(['Live 28'])
    await page.chooseScope('Reporter')
    await value(() => picked).should.eql(['Reporter'])
    await a11yAuditChecked()
  })

  test('RecordedHarness reads the value of the test again on each try of a should', async function () {
    let reads = 0

    await value(() => ++reads).should.equal(3)
  })

  test('RecordedHarness fails with the value that it read last', async function () {
    const { defaultTimeout } = getConfig()
    configure({ defaultTimeout: 100 })
    try {
      const failure = await value(() => 1)
        .should.equal(2)
        .then(
          () => null,
          (error: unknown) => error as { actual?: unknown; expected?: unknown },
        )

      await value(() => failure?.actual).should.equal(1)
      await value(() => failure?.expected).should.equal(2)
    } finally {
      configure({ defaultTimeout })
    }
  })
  test('ShellHarness reads the frame of the desktop window: the controls and the drag region', async function () {
    await render(
      <template>
        <div data-test-kiln-shell data-controls='start' style='color: #111; background: #fff'>
          <div
            class='kiln-sidebar-head'
            style='padding-inline-start: 78px; -webkit-app-region: drag'
          >K</div>
          <div data-test-kiln-toolbar style='-webkit-app-region: drag'>Stacks</div>
        </div>
      </template>,
    )

    await value(() => new ShellHarness(ember()).windowFrame()).should.eql({
      controls: 'start',
      toolbarDrags: true,
      headDrags: true,
      headStart: 78,
    })
    await a11yAuditChecked()
  })

  test('AccountMenuContentHarness reads the note of the demo and the URLs of its links', async function () {
    await render(
      <template>
        <div role='menu' data-test-kiln-account-content style='color: #111; background: #fff'>
          <div role='group' data-test-kiln-demo-note>This is a demo.</div>
          <a href='../' role='menuitem' style='color: #111'>About Kiln</a>
        </div>
      </template>,
    )
    const content = new AccountMenuContentHarness(ember())

    await content.demoNote.should.equal('This is a demo.')
    await content.linkUrl('About Kiln').should.equal('../')
    await a11yAuditChecked()
  })

  test('ShellHarness reads the separator of a side bar, and presses, drags and double clicks it (TP-13)', async function () {
    const keys: string[] = []
    const pointer: string[] = []
    let restored = 0
    const key = (event: KeyboardEvent) => keys.push(event.key)
    const point = (event: PointerEvent) => pointer.push(event.type)
    const restore = () => restored++
    await render(
      <template>
        <div data-test-kiln-shell style='display: flex; color: #111; background: #fff'>
          <nav aria-label='Kiln' data-test-kiln-sidebar style='width: 314px'>Kiln</nav>
          {{! template-lint-disable no-invalid-interactive }}
          <div
            role='separator'
            aria-label='Resize the sidebar'
            aria-orientation='vertical'
            aria-valuenow='314'
            aria-valuemin='240'
            aria-valuemax='480'
            tabindex='0'
            style='width: 8px; height: 40px'
            {{on 'keydown' key}}
            {{on 'pointerdown' point}}
            {{on 'pointermove' point}}
            {{on 'pointerup' point}}
            {{on 'dblclick' restore}}
          ></div>
          <main data-test-kiln-main style='width: 300px'>Stacks</main>
        </div>
      </template>,
    )
    const shell = new ShellHarness(ember())

    await shell.separator('sidebar').should.eql({
      label: 'Resize the sidebar',
      value: 314,
      min: 240,
      max: 480,
    })
    await shell.separator('inspector').should.equal(null)
    await shell.pressSeparator('sidebar', 'ArrowRight')
    await value(() => keys).should.eql(['ArrowRight'])
    await shell.dragSeparator('sidebar', 40)
    await value(() => pointer).should.eql([
      'pointerdown',
      'pointermove',
      'pointermove',
      'pointerup',
    ])
    await shell.restoreSeparator('sidebar')
    await value(() => restored).should.equal(1)
    await a11yAuditChecked()
  })

  test('ShellHarness reads the panes, their colours, the toolbar and the buttons of the panes', async function () {
    let hidden = 0
    let pressed = 0
    const hide = () => hidden++
    const press = () => pressed++
    await render(
      <template>
        <div data-test-kiln-shell style='display: flex; color: #111; background: #fff'>
          <nav
            aria-label='Kiln'
            data-test-kiln-sidebar
            style='width: 314px; background: rgb(245, 244, 241)'
          >
            <button type='button' aria-label='Hide the sidebar (⌘B)' {{on 'click' hide}}>H</button>
          </nav>
          <main data-test-kiln-main style='width: 300px; background: rgb(255, 255, 255)'>
            <div data-test-kiln-toolbar>
              <h1 data-test-kiln-title>Stacks</h1>
              <button
                type='button'
                aria-label='Show the sidebar (⌘B)'
                {{on 'click' hide}}
              >S</button>
              <button
                type='button'
                aria-pressed='true'
                data-test-kiln-inspector-toggle
                {{on 'click' press}}
              >I</button>
              <button
                type='button'
                class='jn-button-variant-default'
                style='background: rgb(180, 83, 9); color: #fff'
              >Go</button>
            </div>
          </main>
          <aside aria-label='Inspector' data-test-kiln-inspector style='width: 320px'>X</aside>
        </div>
      </template>,
    )
    const shell = new ShellHarness(ember())

    await shell.hasTopBar.should.equal(false)
    await shell.hasFooter.should.equal(false)
    await shell.sidebarShown.should.equal(true)
    await shell.inspectorShown.should.equal(true)
    await shell.inspectorLabel.should.equal('Inspector')
    await shell.inspectorPressed.should.equal('true')
    await shell.toolbar.should.equal('Stacks S I Go')
    await value(async () => (await shell.panes()).sidebar.width).should.equal(314)
    await value(async () => (await shell.panes()).inspector.width).should.equal(320)
    await value(() => shell.colors()).should.eql({
      sidebar: 'rgb(245, 244, 241)',
      main: 'rgb(255, 255, 255)',
      primary: 'rgb(180, 83, 9)',
    })
    await shell.hideSidebar()
    await shell.showSidebar()
    await value(() => hidden).should.equal(2)
    await shell.toggleInspector()
    await value(() => pressed).should.equal(1)
    await a11yAuditChecked()
  })
  test('ShellHarness reads the colours of the parts that take the livery', async function () {
    await render(
      <template>
        <div data-test-kiln-shell style='color: #111; background: #fff'>
          <nav
            aria-label='Kiln'
            data-test-kiln-sidebar
            style='background: rgb(242, 244, 248); border-inline-end: 1px solid rgb(1, 2, 3)'
          >
            <span class='kiln-mark' style='background: rgb(47, 91, 211); color: #fff'>A</span>
            <a
              href='#'
              class='kiln-nav-link'
              aria-current='page'
              style='background: rgb(230, 236, 250); color: rgb(20, 40, 120)'
            >Stacks
              <span
                class='kiln-nav-count'
                style='color: rgb(4, 5, 6); background: #fff'
              >3</span></a>
          </nav>
          <main data-test-kiln-main>
            <a href='#' style='color: rgb(7, 8, 9)'>A link</a>
            <button
              type='button'
              class='jn-button-variant-default'
              style='background: rgb(10, 11, 12); color: #fff'
            >Go</button>
            <div role='listbox' aria-label='Rows'>
              <div
                role='option'
                class='lt-list-item'
                aria-selected='true'
                style='background: rgb(13, 14, 15); color: #fff'
              >Row</div>
            </div>
          </main>
        </div>
      </template>,
    )
    const shell = new ShellHarness(ember())

    await value(() => shell.liveryColors()).should.eql({
      mark: 'rgb(47, 91, 211)',
      navCurrent: 'rgb(230, 236, 250)',
      navCurrentText: 'rgb(20, 40, 120)',
      navCount: 'rgb(4, 5, 6)',
      sidebar: 'rgb(242, 244, 248)',
      sidebarLine: 'rgb(1, 2, 3)',
      primary: 'rgb(10, 11, 12)',
      link: 'rgb(7, 8, 9)',
      selectedRow: 'rgb(13, 14, 15)',
    })
    await a11yAuditChecked()
  })

  test('CoderInsightsHarness reads the head, the tabs, the tiles, the run bar, each group and the steps (FR-23)', async function () {
    await render(
      <template>
        <article data-test-kiln-coder-insights style='color: #111; background: #fff'>
          <p data-test-kiln-coder-insights-overline>a/b · TEAM AB</p>
          <h1 data-test-kiln-coder-insights-title>Insights</h1>
          <a href='#x' data-test-kiln-insights-tab>Coder insights 2</a>
          <ul>
            <li>
              <span data-test-kiln-insights-tile-name>Groups that pass</span>
              <span data-test-kiln-insights-tile-value>1</span>
              <span data-test-kiln-insights-tile-note>The dismissed group does not count.</span>
            </li>
          </ul>
          <button type='button' data-test-kiln-insights-run>Run Coder insights</button>
          <code data-test-kiln-insights-run-arg>days=60</code>
          <p data-test-kiln-coder-insights-run-note>Run Coder insights in the Kiln desktop app</p>
          {{! The steps are in the inspector (TP-10): the harness finds them outside the page. }}
          <aside aria-label='How a group becomes a fix' data-test-kiln-insights-how>
            <strong data-test-kiln-insights-step>Find the group.</strong>
          </aside>
          <ul>
            <li data-test-kiln-insight-row>
              <h2><span data-test-kiln-insight-title>A console.log stays in src</span></h2>
              <span data-test-kiln-insight-kind>Check</span>
              <span data-test-kiln-insight-state>Open</span>
              <code data-test-kiln-insight-branch>insights/console-log-in-src</code>
              <p data-test-kiln-insight-why>Why a check: ESLint finds it.</p>
              <span data-test-kiln-insight-evidence>#212 round 2</span>
              <p data-test-kiln-insight-facts>1 pull request</p>
              <a href='https://github.com/a/b/pull/241' data-test-kiln-insight-pr>#241 Coder
                insights: no console.log</a>
              <span data-test-kiln-insight-pr-chip>Draft</span>
              <p data-test-kiln-insight-pr-note>Open · checks pass · live from GitHub</p>
              <span data-test-kiln-insight-before>4 of 10</span>
              <span data-test-kiln-insight-after>None yet</span>
              <p data-test-kiln-insight-change>Not measured</p>
              <p data-test-kiln-insight-recurrence-note>Counts start when #241 merges.</p>
              <button type='button' data-test-kiln-insight-toggle>Hide the findings</button>
              <span data-test-kiln-insight-finding-round>#212 round 2</span>
              <span data-test-kiln-insight-finding-text>A console.log stays.</span>
              <code data-test-kiln-insight-finding-path>src/a.ts:1</code>
              <span data-test-kiln-insight-finding-state>Fixed</span>
              <p data-test-kiln-insight-replay>Replay: 1 of 1 evidence lines flagged.</p>
            </li>
            <li data-test-kiln-insight-row>
              <h2><span data-test-kiln-insight-title>A TODO stays</span></h2>
              <span data-test-kiln-insight-state>Dismissed</span>
              <p data-test-kiln-insight-dismissed>Dismissed on 2026-11-20.</p>
            </li>
          </ul>
        </article>
      </template>,
    )
    const screen = new CoderInsightsHarness(ember())

    await screen.overline.should.equal('a/b · TEAM AB')
    await screen.title.should.equal('Insights')
    await screen.tabs.should.eql(['Coder insights 2'])
    await screen.tiles.should.eql([
      { name: 'Groups that pass', value: '1', note: 'The dismissed group does not count.' },
    ])
    await screen.runButtons.should.equal(1)
    await screen.runArgs.should.eql(['days=60'])
    await screen.runNote.should.equal('Run Coder insights in the Kiln desktop app')
    await screen.steps.should.eql(['Find the group.'])
    await screen.message.should.equal('')
    await screen.stateOf('A TODO stays').should.equal('Dismissed')
    await screen.rows.should.eql([
      {
        title: 'A console.log stays in src',
        kind: 'Check',
        state: 'Open',
        branch: 'insights/console-log-in-src',
        why: 'Why a check: ESLint finds it.',
        evidence: ['#212 round 2'],
        facts: '1 pull request',
        pr: '#241 Coder insights: no console.log',
        prChip: 'Draft',
        prNote: 'Open · checks pass · live from GitHub',
        recurrence: {
          before: '4 of 10',
          after: 'None yet',
          change: 'Not measured',
          note: 'Counts start when #241 merges.',
        },
      },
      {
        title: 'A TODO stays',
        kind: '',
        state: 'Dismissed',
        branch: '',
        why: '',
        evidence: [],
        facts: '',
        pr: '',
        prChip: '',
        prNote: '',
        recurrence: { before: '', after: '', change: '', note: '' },
      },
    ])
    const check = await screen.group('A console.log stays in src')
    await check.toggleText.should.equal('Hide the findings')
    await check.findings.should.eql([
      { round: '#212 round 2', text: 'A console.log stays.', path: 'src/a.ts:1', state: 'Fixed' },
    ])
    await check.replay.should.equal('Replay: 1 of 1 evidence lines flagged.')
    const other = await screen.group('A TODO stays')
    await other.dismissed.should.equal('Dismissed on 2026-11-20.')
    await other.replay.should.equal('')
    await a11yAuditChecked()
  })

  test('CoderInsightsHarness reads the message of a repo with no group (FR-23)', async function () {
    await render(
      <template>
        <article data-test-kiln-coder-insights style='color: #111; background: #fff'>
          <p data-test-kiln-coder-insights-message>a/b has no Coder insights yet.</p>
        </article>
      </template>,
    )
    const screen = new CoderInsightsHarness(ember())

    await screen.message.should.equal('a/b has no Coder insights yet.')
    await screen.runNote.should.equal('')
    await screen.rows.should.eql([])
    await a11yAuditChecked()
  })

  test('StackListHarness reads the Coder insights badges and links, and opens the screen (FR-23, FR-25)', async function () {
    let opened = 0
    const open = (event: Event) => {
      event.preventDefault()
      opened += 1
    }
    await render(
      <template>
        <div data-test-kiln-stack-list style='color: #111; background: #fff'>
          <a href='#/repo/a/b/insights' data-test-kiln-insights-link {{on 'click' open}}><span
              data-test-kiln-insights-link-label
            >Coder insights</span>
            <span data-test-kiln-insight-badge>1 insight</span></a>
          <a href='#/repo/a/c/insights' tabindex='-1' data-test-kiln-insights-link><span
              data-test-kiln-insights-link-label
            >Coder insights</span></a>
        </div>
      </template>,
    )
    const list = new StackListHarness(ember())

    await list.insightBadges.should.eql(['1 insight'])
    await list.insightLinks.should.eql(['Coder insights', 'Coder insights'])
    await list.insightLinksInTabOrder.should.eql([true, false])
    await list.openInsights()
    await value(() => opened).should.equal(1)
    await a11yAuditChecked()
  })

  test('StackListHarness reads the nodes, the trunk, the second line and the key of the Graph view (TP-12)', async function () {
    await render(
      <template>
        <div data-test-kiln-stack-list style='color: #111; background: #fff'>
          <section data-test-kiln-stack-lane>
            <ol>
              <li data-test-kiln-pr>
                <span aria-hidden='true' data-test-kiln-lane-node data-node='fail'></span>
                <span data-test-kiln-pr-number>#229</span>
                <div data-test-kiln-pr-meta><code>virtual/measure</code>
                  <span>· LAT-42</span></div>
              </li>
              <li data-test-kiln-pr>
                <span aria-hidden='true' data-test-kiln-lane-node data-node='ready'></span>
                <span data-test-kiln-pr-number>#224</span>
              </li>
            </ol>
            <p data-test-kiln-lane-trunk><code>main</code></p>
          </section>
          <ul>
            <li data-test-kiln-graph-key-item>Ready to merge</li>
            <li data-test-kiln-graph-key-item>Blocked</li>
          </ul>
        </div>
      </template>,
    )

    const list = new StackListHarness(ember())
    await list.lanes.nodes.should.eql(['fail', 'ready'])
    await list.lanes.trunk.should.equal('main')
    await list.lanes.meta(229).should.equal('virtual/measure · LAT-42')
    await list.graphKey.should.eql(['Ready to merge', 'Blocked'])
    await a11yAuditChecked()
  })

  test('StackListHarness reads the header of each repo of the Cards and the Graph views (TP-11)', async function () {
    await render(
      <template>
        <div data-test-kiln-stack-list style='color: #111; background: #fff'>
          <div data-test-kiln-repo-head><code>joegaudet/harnessed</code>
            <span>5 pull requests</span></div>
          <div data-test-kiln-repo-head><code>joegaudet/kiln</code>
            <span>2 pull requests</span></div>
        </div>
      </template>,
    )

    await new StackListHarness(ember()).repoHeads.should.eql([
      'joegaudet/harnessed 5 pull requests',
      'joegaudet/kiln 2 pull requests',
    ])
    await a11yAuditChecked()
  })

  // The loading state (boards Loading A and Loading B).
  test('ListSkeletonHarness reads the columns, the rows of each group, the status and the shimmer', async function () {
    await render(
      <template>
        <div style='color: #111; background: #fff'><ListSkeleton /></div>
      </template>,
    )
    const skeleton = new ListSkeletonHarness(ember())

    await skeleton.columns.should.eql(['Pull request', 'Review', 'Checks', 'Restack'])
    await skeleton.rows.should.eql([4, 2])
    await skeleton.status.should.equal('Kiln reads your pull requests from GitHub.')
    await skeleton.shimmers.should.equal(true)
    // The head of the table is for a screen reader now, so the skeleton shows no text.
    await a11yAuditChecked(undefined, { text: false })
  })

  test('InspectorSkeletonHarness counts the cards, and RowsSkeletonHarness reads the status', async function () {
    await render(
      <template>
        <InspectorSkeleton />
        <RowsSkeleton @status='Kiln reads the flags.' />
      </template>,
    )

    await new InspectorSkeletonHarness(ember()).cards.should.equal(3)
    await new RowsSkeletonHarness(ember()).status.should.equal('Kiln reads the flags.')
  })

  test('ListStateHarness reads the status and the spinner, and StackListHarness the busy parts', async function () {
    await render(
      <template>
        <div data-test-kiln-stack-list style='color: #111; background: #fff'>
          <button type='button' disabled>Refresh</button>
          <span data-test-kiln-list-state><span role='status'><span
                data-test-kiln-list-spinner
              ></span>From 9:02 AM · Kiln updates the list</span></span>
          <div data-test-kiln-list-progress></div>
          <section data-test-kiln-list-section aria-busy='true'></section>
        </div>
      </template>,
    )
    const list = new StackListHarness(ember())

    await list.state.status.should.equal('From 9:02 AM · Kiln updates the list')
    await list.state.running.should.equal(true)
    await list.refreshDisabled.should.equal(true)
    await list.progress.should.equal(true)
    await list.busy.should.equal(true)
    await new ListStateHarness(ember()).status.should.equal('From 9:02 AM · Kiln updates the list')
  })

  test('SidebarHarness counts the bars of the tree skeleton, and StickPlansHarness sees its skeleton', async function () {
    await render(
      <template>
        <nav data-test-kiln-sidebar aria-label='Kiln' style='color: #111; background: #fff'>
          <div data-test-kiln-tree-skeleton></div>
          <div data-test-kiln-tree-skeleton></div>
        </nav>
        <section data-test-kiln-stick-plans style='color: #111; background: #fff'>
          <ul data-test-kiln-stick-plans-skeleton><li>plan</li></ul>
        </section>
      </template>,
    )

    await new SidebarHarness(ember()).treeSkeleton.should.equal(2)
    await new StickPlansHarness(ember()).loading.should.equal(true)
  })

  test('ConnectionsHarness reads the list, the links and the notes, and clicks the actions', async function () {
    const clicks: string[] = []
    const click = (name: string) => () => clicks.push(name)
    await render(
      <template>
        <div data-test-kiln-connections style='color: #111; background: #fff'>
          <a href='https://github.com/apps/kiln-github/installations/new'>Add a connection ↗</a>
          <h2 data-test-kiln-connections-count>2 connections</h2>
          <p data-test-kiln-connections-note>No key.</p>
          <ul>
            <li data-test-kiln-connection data-login='joegaudet'><span
                data-test-kiln-connection-text
              >joegaudet</span>
              <a href='https://github.com/settings/installations/61001'>Change repositories on
                GitHub</a>
              <button type='button' {{on 'click' (click 'remove joegaudet')}}>Remove</button></li>
            <li data-test-kiln-connection data-login='acme'><span
                data-test-kiln-connection-text
              >acme</span>
              <a href='https://github.com/organizations/acme/settings/installations/2'>Change
                repositories on GitHub</a></li>
          </ul>
          <p role='status' data-test-kiln-connections-notice>Removed the connection to x.</p>
          <button type='button' {{on 'click' (click 'disconnect')}}>Disconnect Kiln</button>
        </div>
      </template>,
    )
    const page = new ConnectionsHarness(ember())

    await page.heading.should.equal('2 connections')
    await page.connections.should.eql(['joegaudet', 'acme'])
    await page.addUrl.should.equal('https://github.com/apps/kiln-github/installations/new')
    await page
      .settingsUrl('acme')
      .should.equal('https://github.com/organizations/acme/settings/installations/2')
    await page.canRemove('joegaudet').should.equal(true)
    await page.canRemove('acme').should.equal(false)
    await page.note.should.equal('No key.')
    await page.notice.should.equal('Removed the connection to x.')
    await page.error.should.equal('')
    await page.loading.should.equal(false)
    await page.canDisconnect.should.equal(true)
    await page.remove('joegaudet')
    await page.disconnect()
    await value(() => clicks).should.eql(['remove joegaudet', 'disconnect'])
    await a11yAuditChecked()
  })

  test('ConnectionsHarness reads a failed read, and clicks Try again', async function () {
    let tries = 0
    const again = () => tries++
    await render(
      <template>
        <div data-test-kiln-connections style='color: #111; background: #fff'>
          <p data-test-kiln-connections-error>Kiln cannot read the connections.</p>
          <button type='button' {{on 'click' again}}>Try again</button>
        </div>
      </template>,
    )
    const page = new ConnectionsHarness(ember())

    await page.error.should.equal('Kiln cannot read the connections.')
    await page.connections.should.eql([])
    await page.canDisconnect.should.equal(false)
    await page.tryAgain()
    await value(() => tries).should.equal(1)
    await a11yAuditChecked()
  })

  test('ConnectionConfirmHarness reads the confirm, and confirms or cancels', async function () {
    const clicks: string[] = []
    const click = (name: string) => () => clicks.push(name)
    await render(
      <template>
        <div
          role='alertdialog'
          aria-labelledby='c-title'
          data-test-kiln-connection-confirm
          style='color: #111; background: #fff'
        >
          <h2 id='c-title'>Remove the connection to acme?</h2>
          <p data-test-kiln-connection-confirm-text>Kiln can no longer read acme.</p>
          <p data-test-kiln-connection-confirm-error>The server failed.</p>
          <button type='button' {{on 'click' (click 'cancel')}}>Cancel</button>
          <button
            type='button'
            aria-busy='true'
            data-test-kiln-connection-confirm-action
            {{on 'click' (click 'confirm')}}
          >Try again</button>
        </div>
      </template>,
    )
    const confirm = new ConnectionConfirmHarness(ember())

    await confirm.title.should.equal('Remove the connection to acme?')
    await confirm.description.should.equal('Kiln can no longer read acme.')
    await confirm.error.should.equal('The server failed.')
    await confirm.action.should.equal('Try again')
    await confirm.busy.should.equal(true)
    await confirm.confirm()
    await confirm.cancel()
    await value(() => clicks).should.eql(['confirm', 'cancel'])
    await a11yAuditChecked()
  })

  test('AccountMenuContentHarness chooses an item of the open menu', async function () {
    const chosen: string[] = []
    const choose = () => chosen.push('Connections')
    await render(
      <template>
        <div role='menu' data-test-kiln-account-content style='color: #111; background: #fff'>
          <div role='menuitem' tabindex='-1' {{on 'click' choose}}>Connections</div>
        </div>
      </template>,
    )
    await new AccountMenuContentHarness(ember()).choose('Connections')
    await value(() => chosen).should.eql(['Connections'])
    await a11yAuditChecked()
  })
})
