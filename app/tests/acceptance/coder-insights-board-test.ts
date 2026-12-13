import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { setupToaster, ToasterHarness } from '@ember-joinery/test-support'
import { ember } from '@harnessed-ts/ember'
import { CoderInsightsHarness, ShellHarness } from '@kiln/test-support'
import { harnessedInsightsHost } from 'kiln/stories/seed'
import { atWidth, fakeClipboard, resetWidth, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

// The Coder insights screen of ember-workbench/harnessed, the data set of the board InsightsCoder.
const SCREEN = '/repo/ember-workbench/harnessed/insights'

module(
  'Acceptance | the Coder insights screen of the board InsightsCoder (FR-23, WI-15)',
  function (hooks) {
    setupApplicationTest(hooks)
    setupToaster(hooks)
    hooks.afterEach(() => resetWidth())

    test('the head, the tabs of the Insights area and the tiles show the board words', async function () {
      await startKiln(this.owner, harnessedInsightsHost())
      await visit(SCREEN)
      const screen = new CoderInsightsHarness(ember())

      await screen.overline.should.equal('ember-workbench/harnessed · TEAM HAR')
      await screen.title.should.equal('Insights')
      await screen.tabs.should.eql(['Coder insights 4'])
      await screen.tiles.should.eql([
        {
          name: 'Open insight pull requests',
          value: '1 of 3 allowed',
          note: '#147 is a draft. The argument open=3 sets the limit.',
        },
        {
          name: 'Groups that pass',
          value: '3',
          note: '3 pull requests or more, from 2 branches or more, in 60 days. The dismissed group does not count.',
        },
        {
          name: 'Measured fixes',
          value: '1 ↓ recurrence −67%',
          note: 'Focus goes back to the button when a dialog closes: 3 of 10 before #124, 1 of 10 after.',
        },
      ])
      await screen.runArgs.should.eql(['days=60', 'prs=3', 'branches=2', 'open=3'])
      await screen.steps.should.eql([
        'Find the group.',
        'Pick the first kind that fits.',
        'Open one pull request.',
        'Measure after the merge.',
      ])
      await a11yAuditChecked()
    })

    test('the four groups show their kind, state, evidence, insight pull request and recurrence', async function () {
      await startKiln(this.owner, harnessedInsightsHost())
      await visit(SCREEN)

      await new CoderInsightsHarness(ember()).rows.should.eql([
        {
          title: 'A console.log stays in src',
          kind: 'Check',
          state: 'Open',
          branch: 'insights/console-log-in-src',
          why: 'Why a check: ESLint finds it on each push, so no person must see it. The fix adds no-console for src/.',
          evidence: ['#131 round 2', '#134 round 1', '#138 round 1', '#141 round 1'],
          facts: '4 pull requests · 4 branches · 4 fixed · 2026-11-18 to 2026-12-04',
          pr: '#147 Coder insights: no console.log in src',
          prChip: 'Draft',
          prNote: 'Open · checks pass · live from GitHub',
          recurrence: {
            before: '4 of 10',
            after: 'None yet',
            change: 'Not measured',
            note: 'Counts start when #147 merges.',
          },
        },
        {
          title: 'The team accepts CQ-CC on state label functions',
          kind: 'Guide',
          state: 'Listed',
          branch: 'insights/state-label-cq-cc',
          why: 'Why a review guide line: The team keeps these functions, so one line in REVIEW.md stops the noise.',
          evidence: ['#126 round 1', '#129 round 2', '#133 round 1'],
          facts: '3 pull requests · 3 branches · 3 accepted · 2026-11-10 to 2026-11-27',
          pr: 'No pull request yet. Each run opens one pull request, and the last run opened #147. The next run opens this one.',
          prChip: '',
          prNote: '',
          recurrence: {
            before: '3 of 10',
            after: 'None yet',
            change: 'Not measured',
            note: 'Counts start after the merge.',
          },
        },
        {
          title: 'Focus goes back to the button when a dialog closes',
          kind: 'Rule',
          state: 'Measured',
          branch: 'insights/dialog-focus-return',
          why: 'Why a rule: No program finds it, so .claude/rules/dialog-focus.md tells the agent before it writes the code.',
          evidence: ['#112 round 2', '#118 round 1', '#121 round 1'],
          facts: '3 pull requests · 3 branches · 3 fixed · 2026-10-14 to 2026-10-29',
          pr: '#124',
          prChip: 'Merged',
          prNote: '',
          recurrence: {
            before: '3 of 10',
            after: '1 of 10',
            change: '−67%',
            note: 'Over 10 pull requests after #124.',
          },
        },
        {
          title: 'A new GitHub query needs its schema test',
          kind: 'Skill',
          state: 'Dismissed',
          branch: 'insights/github-query-schema-test',
          why: 'Why a skill: The fix has many steps: the query, its fixture and its schema test.',
          evidence: ['#108 round 1', '#115 round 1', '#119 round 2'],
          facts: '3 pull requests · 3 branches · 2 fixed · 2026-10-09 to 2026-10-27',
          pr: 'No pull request. The group is dismissed.',
          prChip: '',
          prNote: '',
          recurrence: {
            before: '3 of 10',
            after: 'None yet',
            change: 'Not measured',
            note: 'Dismissed groups are not measured.',
          },
        },
      ])
      await a11yAuditChecked()
    })

    test('the Check card shows its evidence findings and its replay; the other cards show them on a click', async function () {
      await startKiln(this.owner, harnessedInsightsHost())
      await visit(SCREEN)
      const screen = new CoderInsightsHarness(ember())
      const check = await screen.group('A console.log stays in src')
      const rule = await screen.group('Focus goes back to the button when a dialog closes')

      await check.toggleText.should.equal('Hide the findings')
      await check.findings.should.eql([
        {
          round: '#131 round 2',
          text: 'A console.log prints each worker start. Use the logger or remove it.',
          path: 'packages/runner/src/pool.ts:57',
          state: 'Fixed',
        },
        {
          round: '#134 round 1',
          text: 'A console.log stays from a debug session.',
          path: 'packages/runner/src/reporter.ts:22',
          state: 'Fixed',
        },
        {
          round: '#138 round 1',
          text: 'The config loader prints the merged config with console.log.',
          path: 'packages/core/src/config.ts:88',
          state: 'Fixed',
        },
        {
          round: '#141 round 1',
          text: 'A console.log prints the exit code of each run.',
          path: 'packages/runner/src/runner.ts:140',
          state: 'Fixed',
        },
      ])
      await check.replay.should.equal('Replay: 4 of 4 evidence lines flagged; 0 new hits on main.')
      await rule.toggleText.should.equal('Show 3 findings')
      await rule.findings.should.eql([])

      await rule.toggle()

      await rule.toggleText.should.equal('Hide the findings')
      await rule.findings.should.have.length(3)
      await a11yAuditChecked()
    })

    test('the dismissed group shows its date and reason', async function () {
      await startKiln(this.owner, harnessedInsightsHost())
      await visit(SCREEN)

      await (
        await new CoderInsightsHarness(ember()).group('A new GitHub query needs its schema test')
      ).dismissed.should.equal(
        'Dismissed on 2026-11-20: "The team writes these by hand." The skill lists this group and opens no pull request for it.',
      )
      await a11yAuditChecked()
    })

    test('"Run Coder insights" copies the command with its arguments, and a toast says "Copied"', async function () {
      await startKiln(this.owner, harnessedInsightsHost())
      const writes = fakeClipboard(this.owner)
      await visit(SCREEN)

      await new CoderInsightsHarness(ember()).run()

      await value(() => writes).should.eql(['/coder-insights days=60 prs=3 branches=2 open=3'])
      await value(() => new ToasterHarness().titles).should.eql(['Copied'])
      await a11yAuditChecked()
    })

    test('the bar has Insights, and it marks the screen as the current page', async function () {
      await startKiln(this.owner, harnessedInsightsHost())
      await visit('/')
      const shell = new ShellHarness(ember())

      await shell.nav.should.eql(['Stacks', 'Review requests', 'Plans', 'Insights'])
      await shell.openNav('Insights')

      await value(currentURL).should.equal(SCREEN)
      await shell.navCurrent.should.equal('Insights')
      await a11yAuditChecked()
    })

    test('on a phone, the screen does not scroll to the side (NFR-8)', async function () {
      await startKiln(this.owner, harnessedInsightsHost())
      await visit(SCREEN)
      await atWidth(390)

      await new ShellHarness(ember()).scrollsSideways.should.be.false()
      await a11yAuditChecked()
    })
  },
)
