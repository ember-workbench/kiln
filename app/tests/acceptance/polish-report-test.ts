import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { setupToaster } from '@ember-joinery/test-support'
import { ember } from '@harnessed-ts/ember'
import { harnessedReportPage, pageAnswer, PWA } from '@kiln/host'
import { FilesHarness, PolishReportHarness, PrFrameHarness } from '@kiln/test-support'
import { callsOf, fakeClipboard, startKiln } from 'kiln/tests/helpers/kiln'
import { stack5Host } from 'kiln/stories/seed'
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

    test('the stack rail of #144 shows a mini ladder for each pull request of Stack #5', async function () {
      await startKiln(this.owner, stack5Host())
      await visit('/')
      await visit(`${PR}/polish`)
      const frame = new PrFrameHarness(ember())

      await frame.railLadder(145).should.eql(['Not polished', 0])
      await frame.railLadder(144).should.eql(['100 · 3 rounds', 3])
      await frame.railLadder(142).should.eql(['84 · stale', 1])
      await frame.railLadder(141).should.eql(['86 · 2 rounds', 2])
      await a11yAuditChecked()
    })

    test('the link over the frame names the stack and its plan, and opens the stack page', async function () {
      await startKiln(this.owner, stack5Host())
      await visit('/')
      await visit(`${PR}/polish`)
      const frame = new PrFrameHarness(ember())

      await frame.stackLink.should.equal('Stack #5 · Playwright driver')
      await frame.openStack()

      await value(currentURL).should.equal('/stack/joegaudet/harnessed/5')
      await a11yAuditChecked()
    })

    test('the plan panel of #144 shows the acceptance criteria of WI-3 from the PRD page', async function () {
      await startKiln(this.owner, stack5Host())
      await visit(`${PR}/polish`)

      await new PrFrameHarness(ember()).criteria.should.eql([
        'FR-3 Given a suite When it runs Then it runs in Chromium, Firefox and WebKit with the same tests',
        'FR-4 Given a test that fails When the suite ends Then the output folder has its trace and a screenshot',
        'FR-6 Given a suite with an option that is not correct When the suite starts Then the run stops and names the option',
        'NFR-2 Given two tests When they run Then each test has its own browser context',
      ])
      await a11yAuditChecked()
    })

    // Board PullRequest: the line of the stack over the frame, then the head of #144.
    test('the head of #144 has the line of the stack, the state, the branches, the checks and the tabs (board PullRequest)', async function () {
      await startKiln(this.owner, stack5Host())
      await visit('/')
      await visit(`${PR}/polish`)
      const frame = new PrFrameHarness(ember())

      await frame.stackLink.should.equal('Stack #5 · Playwright driver')
      await frame.updated.should.equal('Updated 0 s ago')
      await frame.overline.should.equal('joegaudet/harnessed · stack #5 · 3 of 4')
      await frame.state.should.equal('To review')
      await frame.branches.should.equal(
        'dokafor wants to merge 7 commits into feat/driver-interface from feat/playwright-driver',
      )
      await frame.checksLine.should.equal('12 checks passed')
      await frame.tabs.should.eql([
        'Conversation 6',
        'Commits 7',
        'Checks 12',
        'Files changed 9',
        'Documents 5',
        'Polish 3',
      ])
      await frame.railTodo.should.equal('main 2 to do: re-review #142, then review #144.')
      await a11yAuditChecked()
    })

    // In the PWA: the desktop app opens only the links to github.com, so it shows no link to the PRD.
    test('the plan of #144 has its work item, what it covers, the tests of its criteria and its decisions (board PullRequest)', async function () {
      await startKiln(this.owner, stack5Host(PWA))
      // The list gives the pull request of the blocker WI-2.
      await visit('/')
      await visit(`${PR}/polish`)
      const frame = new PrFrameHarness(ember())

      await frame.planTabs.should.eql(['Plan', 'Claude'])
      await frame.planTitle.should.equal('Plan of #144')
      await frame.workItem.should.equal('WI-3 The Playwright driver')
      await frame.workItemAbout.should.equal(
        'PRD Playwright driver · 5 points · after WI-2 (#142) · issue HAR-62',
      )
      await frame.covers.should.eql([
        'FR-3 A suite runs in Chromium, Firefox and WebKit with no change to its tests.',
        'FR-4 A failed test keeps its Playwright trace and a screenshot.',
        'FR-6 The driver reads the browser, the viewport and the time limit from the suite.',
        'NFR-2 No two tests share a browser context.',
      ])
      await frame.criteriaTests.should.eql([
        'driver.test.ts',
        'trace.test.ts',
        'No test yet',
        'No test yet',
      ])
      await frame.decisions.should.eql(['ADR-0011 Drivers implement one interface.'])
      await frame
        .linkOf('Open WI-3 in the PRD')
        .should.equal(
          'https://joegaudet.com/harnessed/docs/prd/2026-12-01-playwright-driver/index.html#WI-3',
        )
      await a11yAuditChecked()

      await frame.openPlanTab('Claude')
      await frame.claudeNote.should.equal('The Claude panel works in the Kiln desktop app.')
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

    // The demo is the PWA: the link of the stack goes back, so the frame has no Back button.
    test('in the PWA, the frame of #144 has the link of the stack and no Back button', async function () {
      await startKiln(this.owner, stack5Host(PWA))
      await visit('/')
      await visit(`${PR}/polish`)
      const frame = new PrFrameHarness(ember())

      await frame.stackLink.should.equal('Stack #5 · Playwright driver')
      await frame.hasBack.should.be.false()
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

      await report.crumbs.should.eql([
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
      await report.frameDocument.should.equal(harnessedReportPage(3))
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
      await report.frameDocument.should.equal(harnessedReportPage(1))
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
