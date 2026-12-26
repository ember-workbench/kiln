import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { setupToaster } from '@ember-joinery/test-support'
import { ember } from '@harnessed-ts/ember'
import { harnessedReportPage, pageAnswer, PWA } from '@kiln/host'
import {
  FilesHarness,
  PolishReportHarness,
  PrFrameHarness,
  PrInspectorHarness,
} from '@kiln/test-support'
import { callsOf, fakeClipboard, startKiln } from 'kiln/tests/helpers/kiln'
import { stack5Host } from 'kiln/stories/seed'
import { scriptless } from 'kiln/components/polish-report'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const PR = '/pr/joegaudet/harnessed/144'
const KB = 'https://joegaudet.com/harnessed/docs/quality'

// #144 of Stack #5 of joegaudet/harnessed: the boards PullRequest and PolishReport of the design
// canvas. Each round has a report page in the quality folder of the knowledge base.
module(
  'Acceptance | the Polish tab of #144 and the polish report of a round (FR-16)',
  function (hooks) {
    setupApplicationTest(hooks)
    setupToaster(hooks)

    test('the Polish tab of #144 shows the ladder of the board, round 3 first', async function () {
      await startKiln(this.owner, stack5Host())
      // The list gives the status of the ladder: the compare call of its last round (FR-15).
      await visit('/')
      await visit(`${PR}/polish`)
      const tab = new PrFrameHarness(ember()).polishTab

      await tab.summary.should.equal(
        '3 rounds · level medium · up to date at a1c9e02 · posted by kiln[bot]',
      )
      await tab.roundCards.should.eql([
        'Round 3 2026-12-06 100 from 89 +11 None open a1c9e02',
        'Round 2 2026-12-05 89 from 52 +37 1 open 8e04b71',
        'Round 1 2026-12-04 52 from 36 +16 3 open 5c1d2aa',
      ])
      await tab.start.should.equal('Start: health 36, before round 1.')
      await tab.heading.should.equal('Round 3 of 3')
      await tab.health.should.equal('89 → 100 +11')
      // The gates of the round come from its marker review: the table of the round record.
      await tab.gates.should.equal('Gates 3 ran pnpm lint · pnpm typecheck · pnpm test')
      await tab.tally.should.equal('2 · 0 · 0')
      await tab.findings.should.eql([
        'Nit Code quality The timeout 30000 has no name. Use DEFAULT_TIMEOUT. packages/playwright/src/driver.ts:77 Fixed in a1c9e02 Fixed Show in the diff',
        'Nit Code review close does not wait for the trace to flush. packages/playwright/src/driver.ts:103 Fixed in a1c9e02 Fixed Show in the diff',
      ])
      await tab.reportNote.should.equal(
        'The report is in the knowledge base at docs/quality/2026-12-06-feat-playwright-driver, committed with the round.',
      )
      await a11yAuditChecked()
    })

    // Board Main: the breadcrumb of the toolbar names the repo, the stack and the pull request.
    test('the crumb Stack #5 of the toolbar opens the stack page', async function () {
      await startKiln(this.owner, stack5Host())
      await visit('/')
      await visit(`${PR}/polish`)
      const frame = new PrFrameHarness(ember())

      await frame.crumbs.should.eql(['harnessed', 'Stack #5', '#144 Add the Playwright driver'])
      await frame.openCrumb('Stack #5')

      await value(currentURL).should.equal('/stack/joegaudet/harnessed/5')
      await a11yAuditChecked()
    })

    test('the head of #144 has the eyebrow, the branches, the signals and the tabs (board Main)', async function () {
      await startKiln(this.owner, stack5Host())
      await visit('/')
      await visit(`${PR}/polish`)
      const frame = new PrFrameHarness(ember())

      await frame.position.should.equal('3 of 4')
      await frame.overline.should.equal('Pull request · joegaudet/harnessed')
      await frame.branches.should.equal(
        'dokafor wants to merge 7 commits into feat/driver-interface from feat/playwright-driver',
      )
      await frame.signals.should.eql([
        'Review required',
        'Checks pass',
        'Up to date',
        'Ready',
        'Polish 100, 3 rounds',
      ])
      await frame.tabs.should.eql([
        'Conversation 6',
        'Commits 7',
        'Checks 12',
        'Files changed 9',
        'Documents 5',
        'Polish 3',
      ])
      await new PrInspectorHarness(ember()).openTab('Review')
      await new PrInspectorHarness(ember()).mergeLine.should.equal(
        'Ready to merge: #141. 2 to do: re-review #142, then review #144.',
      )
      await a11yAuditChecked()
    })

    test('the Plan tab of the inspector has the links of #144 (board Main)', async function () {
      await startKiln(this.owner, stack5Host(PWA))
      await visit('/')
      await visit(`${PR}/polish`)
      const inspector = new PrInspectorHarness(ember())

      await inspector.tabs.should.eql(['Plan', 'Review', 'Details'])
      await inspector.plan.should.eql([
        ['Issue', 'HAR-62 from the description: "Fixes HAR-62"'],
        ['Work item', 'WI-3 The Playwright driver in the PRD Playwright driver'],
        ['Covers', 'FR-3, FR-4, FR-6, NFR-2'],
        ['ADRs', 'ADR-0011 Drivers implement one interface'],
        ['Epic', 'https://linear.app/workbench/issue/HAR-58'],
      ])
      await inspector
        .linkOf('WI-3 The Playwright driver')
        .should.equal(
          'https://joegaudet.com/harnessed/docs/prd/2026-12-01-playwright-driver/index.html#WI-3',
        )
      await a11yAuditChecked()
    })

    test('Documents of #144 lists the pages of its links and its polish reports, and opens a report', async function () {
      await startKiln(this.owner, stack5Host())
      await visit(`${PR}/documents`)
      const frame = new PrFrameHarness(ember())

      await frame.documents.should.eql([
        'Pages of its links Playwright driver docs/prd/2026-12-01-playwright-driver/index.html',
        'Pages of its links Drivers implement one interface docs/adr/0011-drivers-implement-one-interface/index.html',
        'Polish reports Round 1 docs/quality/2026-12-04-feat-playwright-driver/index.html',
        'Polish reports Round 2 docs/quality/2026-12-05-feat-playwright-driver/index.html',
        'Polish reports Round 3 docs/quality/2026-12-06-feat-playwright-driver/index.html',
      ])
      await a11yAuditChecked()

      await frame.openDocument('Round 3')
      await value(currentURL).should.equal(`${PR}/polish/3`)
    })

    // Board PullRequest: "Files changed 9" opens the 9 files of #144, the report pages too.
    test('Files changed of #144 lists its 9 files', async function () {
      await startKiln(this.owner, stack5Host())
      await visit(`${PR}/files`)

      await value(async () => (await new FilesHarness(ember()).tree()).length).should.equal(9)
      await new FilesHarness(ember()).current.should.equal(
        'docs/quality/2026-12-04-feat-playwright-driver/index.html',
      )
      await a11yAuditChecked()
    })

    test('Refresh over the frame reads the list and #144 again', async function () {
      const { host } = await startKiln(this.owner, stack5Host())
      await visit('/')
      await visit(`${PR}/polish`)
      const reads = () => callsOf(host).filter(call => call.startsWith('KilnPr')).length
      const before = reads()

      await new PrFrameHarness(ember()).press('Refresh')

      await value(reads).should.equal(before + 1)
      await value(
        () => callsOf(host).filter(call => call.startsWith('KilnList')).length,
      ).should.equal(2)
    })

    test('round 2 of #144 counts 2 fixed, 1 accepted and 1 not fixed', async function () {
      await startKiln(this.owner, stack5Host())
      await visit(`${PR}/polish`)
      const tab = new PrFrameHarness(ember()).polishTab

      await tab.openRound(2)

      await tab.heading.should.equal('Round 2 of 3')
      await tab.tally.should.equal('2 · 1 · 1')
      await tab.findings.should.have.length(4)
      await a11yAuditChecked()
    })

    test('"Copy the team link" copies the address of the report in the knowledge base', async function () {
      await startKiln(this.owner, stack5Host())
      const writes = fakeClipboard(this.owner)
      await visit(`${PR}/polish`)

      await new PrFrameHarness(ember()).polishTab.copyTeamLink()

      await value(() => writes).should.eql([`${KB}/2026-12-06-feat-playwright-driver/index.html`])
      await a11yAuditChecked()
    })

    test('"Open the report" opens the report of round 3 in Kiln', async function () {
      await startKiln(this.owner, stack5Host())
      await visit(`${PR}/polish`)

      await new PrFrameHarness(ember()).polishTab.openReport()

      await value(currentURL).should.equal(`${PR}/polish/3`)
      const report = new PolishReportHarness(ember())
      await report.title.should.equal('The polish report of round 3')
      await a11yAuditChecked()
    })

    test('the report page shows the Kiln chrome of the board and the page in a sandboxed frame', async function () {
      await startKiln(this.owner, stack5Host())
      await visit(`${PR}/polish/3`)
      const report = new PolishReportHarness(ember())

      // The same crumbs as the PR frame (board Main), then the Polish tab and the report.
      await report.crumbs.should.eql([
        'harnessed',
        'Stack #5',
        '#144 Add the Playwright driver',
        'Polish',
        'The report of round 3',
      ])
      await report.where.should.equal(
        'polish-once wrote it with the round, and committed it to the knowledge base at docs/quality/2026-12-06-feat-playwright-driver/index.html.',
      )
      await report.rounds.should.eql(['Round 1', 'Round 2', 'Round 3'])
      await report.selectedRound.should.equal('Round 3')
      // The desktop app opens only links to github.com (NFR-1): it shows the address as text.
      await report.knowledgeBaseLink.should.equal(null)
      await report.note.should.equal(
        'Kiln shows the report page in a sandboxed frame with no token. The page comes from the pull request, so Kiln does not trust it. The page scrolls inside the frame.',
      )
      // The frame allows nothing: no script, no same origin, no form and no top navigation.
      await report.frameSandbox.should.equal('')
      await report.frameDocument.should.equal(scriptless(harnessedReportPage(3)))
      await a11yAuditChecked()
    })

    test('in the PWA, "Open in the knowledge base" links the report page under pagesUrl', async function () {
      await startKiln(this.owner, stack5Host(PWA))
      await visit(`${PR}/polish/3`)

      await new PolishReportHarness(ember()).knowledgeBaseLink.should.equal(
        `${KB}/2026-12-06-feat-playwright-driver/index.html`,
      )
      await a11yAuditChecked()
    })

    test('the round switch opens the report of round 1', async function () {
      await startKiln(this.owner, stack5Host())
      await visit(`${PR}/polish/3`)
      const report = new PolishReportHarness(ember())

      await report.openRound(1)

      await value(currentURL).should.equal(`${PR}/polish/1`)
      await report.title.should.equal('The polish report of round 1')
      await report.frameDocument.should.equal(scriptless(harnessedReportPage(1)))
      await a11yAuditChecked()
    })

    test('"Back to the Polish tab" opens the Polish tab of #144', async function () {
      await startKiln(this.owner, stack5Host())
      await visit(`${PR}/polish/2`)

      await new PolishReportHarness(ember()).back()

      await value(currentURL).should.equal(`${PR}/polish`)
      await a11yAuditChecked()
    })

    test('a report page that is not in the knowledge base shows a message and no frame', async function () {
      await startKiln(this.owner, stack5Host().respond('KilnPage', pageAnswer({})))
      await visit(`${PR}/polish/3`)
      const report = new PolishReportHarness(ember())

      await report.message.should.equal(
        'Kiln cannot find docs/quality/2026-12-06-feat-playwright-driver/index.html on the branch of #144.',
      )
      await report.frameSandbox.should.equal(null)
      await a11yAuditChecked()
    })

    test('a round that the ladder does not have shows a message', async function () {
      await startKiln(this.owner, stack5Host())
      await visit(`${PR}/polish/9`)
      const report = new PolishReportHarness(ember())

      await report.message.should.equal('#144 has no polish round 9.')
      await a11yAuditChecked()
    })
  },
)
