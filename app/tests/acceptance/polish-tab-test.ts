import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { setupToaster, ToasterHarness } from '@ember-joinery/test-support'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import { laddersAnswer, polishTree, prAnswer, prNode, type FakeHost } from '@kiln/host'
import { PrFrameHarness } from '@kiln/test-support'
import { fakeClipboard, fakeHost, startKiln, withPolish } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'
import type ClipboardService from 'kiln/services/clipboard'

const PR = '/pr/joegaudet/ember-lattice'

/** The marker review of round 1 of #229, as skillsaw polish-once posts it (FR-16). */
function withMarkerReview(host: FakeHost): FakeHost {
  const node = prNode(229)
  return host.respond(
    'KilnPr',
    prAnswer({
      229: {
        timelineItems: {
          totalCount: 2,
          nodes: [
            ...node.timelineItems.nodes,
            {
              __typename: 'PullRequestReview',
              author: { login: 'kiln-bot' },
              state: 'COMMENTED',
              submittedAt: '2026-12-05T10:00:00Z',
              bodyHTML: '<h3>Round 1</h3><p>The round fixed 2 findings.</p>',
              body: '### Round 1\n\nThe round fixed 2 findings.\n\n<!-- skillsaw:polish {"round":1} -->',
            },
          ],
        },
      },
    }),
  )
}

/** The host of `withPolish`, with another tree.json. */
function withLadders(tree: ReturnType<typeof polishTree>): FakeHost {
  const text = JSON.stringify(tree)
  const heads = [224, 226, 229, 231].flatMap(n => [`${n}`.padStart(40, '0'), prNode(n).headRefOid])
  return withPolish(fakeHost()).respond(
    'KilnLadders',
    laddersAnswer(Object.fromEntries(heads.map(head => [head, text]))),
  )
}

async function usePolish(owner: Owner, host: FakeHost = fakeHost()) {
  return (await startKiln(owner, withPolish(host))).host
}

module('Acceptance | the Polish tab of the PR frame (FR-16, FR-24, NFR-8)', function (hooks) {
  setupApplicationTest(hooks)
  setupToaster(hooks)

  test('Polish is the fifth tab, with the count of rounds (FR-16)', async function () {
    await usePolish(this.owner)
    await visit(`${PR}/226/conversation`)
    const frame = new PrFrameHarness(ember())

    await frame.tabs.should.eql([
      'Conversation 2',
      'Files changed 7',
      'Checks 4',
      'Commits 4',
      'Documents 2',
      'Polish 2',
    ])
    await frame.openTab('Polish')
    await value(currentURL).should.equal(`${PR}/226/polish`)
    await frame.selectedTab.should.equal('Polish 2')
    await a11yAuditChecked()
  })

  test('#226 with 2 rungs lists round 2 and round 1, and round 2 shows its findings by severity, pass and state (FR-16)', async function () {
    await usePolish(this.owner)
    await visit(`${PR}/226/polish`)
    const tab = new PrFrameHarness(ember()).polishTab

    await tab.rounds.should.eql(['Round 2', 'Round 1'])
    await tab.selectedRound.should.equal('Round 2')
    await tab.heading.should.equal('Round 2 of 2')
    await tab.health.should.equal('72 → 81 +9')
    await tab.findings.should.eql([
      'Nit Code quality The name m is short. packages/virtual/src/measure.ts:12 Fixed in b226002 Fixed Show in the diff',
      'Important Code review The test does not wait for the observer. packages/virtual/tests/measure.test.ts Not fixed Show in the diff',
    ])
    await tab.reportLink.should.equal('https://claude.ai/artifact/Round2')
    await a11yAuditChecked()
  })

  test('a click on round 1 shows the findings of round 1 (FR-16)', async function () {
    await usePolish(this.owner)
    await visit(`${PR}/226/polish`)
    const tab = new PrFrameHarness(ember()).polishTab

    await tab.openRound(1)

    await tab.selectedRound.should.equal('Round 1')
    await tab.health.should.equal('64 → 72 +8')
    await tab.findings.should.eql([
      'Important Code quality measure() reads the layout in a loop. packages/virtual/src/measure.ts:40 Fixed in b226001 Fixed Show in the diff',
    ])
    await a11yAuditChecked()
  })

  test('Documents links a changed page at the head, and gives no link to a deleted page', async function () {
    const file = (path: string, changeType: 'MODIFIED' | 'DELETED') => ({
      path,
      changeType,
      additions: 1,
      deletions: 1,
      viewerViewedState: 'UNVIEWED' as const,
    })
    const nodes = [
      file('docs/adr/old/index.html', 'DELETED'),
      file('docs/adr/c# notes/index.html', 'MODIFIED'),
    ]
    await usePolish(
      this.owner,
      fakeHost().respond('KilnPr', prAnswer({ 226: { files: { totalCount: 2, nodes } } })),
    )
    await visit(`${PR}/226/documents`)

    const frame = new PrFrameHarness(ember())
    await frame.documentLink('docs/adr/old/index.html').should.equal(null)
    await frame
      .documentLink('docs/adr/c# notes/index.html')
      .should.equal(
        `https://github.com/joegaudet/ember-lattice/blob/${prNode(226).headRefOid}/docs/adr/c%23%20notes/index.html`,
      )
    await a11yAuditChecked()
  })

  test('another pull request opens at its newest round, not at the round of the last one', async function () {
    const tree = polishTree()
    const { artifacts } = tree
    artifacts['polish/virtual-measure'].rungs = artifacts['polish/virtual-port-tests'].rungs
    await startKiln(this.owner, withLadders(tree))
    await visit(`${PR}/229/polish`)
    await visit(`${PR}/226/polish`)
    const tab = new PrFrameHarness(ember()).polishTab
    await tab.openRound(1)

    await visit(`${PR}/229/polish`)

    await tab.rounds.should.eql(['Round 2', 'Round 1'])
    await tab.selectedRound.should.equal('Round 2')
    await a11yAuditChecked()
  })

  test('a finding with a state that Kiln does not know shows the state as it is', async function () {
    const tree = polishTree()
    const rung = tree.artifacts['polish/virtual-port-tests'].rungs[1] as { findings: object[] }
    rung.findings = rung.findings.map(f => ({ ...f, state: 'constructor' }))
    await startKiln(this.owner, withLadders(tree))
    await visit(`${PR}/226/polish`)

    const tab = new PrFrameHarness(ember()).polishTab
    const [first] = await tab.findings()
    await value(() => first).should.match(/ constructor Show in the diff$/)
    await a11yAuditChecked()
  })

  test('"Show in the diff" opens Files changed at the file and the line of the finding (FR-16)', async function () {
    await usePolish(this.owner)
    await visit(`${PR}/226/polish`)
    const tab = new PrFrameHarness(ember()).polishTab

    await tab.showInDiff(0)

    await value(currentURL).should.equal(
      `${PR}/226/files?file=packages%2Fvirtual%2Fsrc%2Fmeasure.ts&line=12`,
    )
    await a11yAuditChecked()
  })

  test('a rung with no findings and a marker review shows the detail of the marker review (FR-16)', async function () {
    await usePolish(this.owner, withMarkerReview(fakeHost()))
    await visit(`${PR}/229/polish`)
    const tab = new PrFrameHarness(ember()).polishTab

    await tab.rounds.should.eql(['Round 1'])
    await tab.findings.should.eql([])
    await tab.markerReview.should.contain('The round fixed 2 findings.')
    await a11yAuditChecked()
  })

  test('a rung with no findings and no marker review says so (FR-16)', async function () {
    await usePolish(this.owner)
    await visit(`${PR}/229/polish`)
    const tab = new PrFrameHarness(ember()).polishTab

    await tab.markerReview.should.equal('')
    await tab.empty.should.equal(
      'The rung has no findings, and the pull request has no review of this round.',
    )
    await a11yAuditChecked()
  })

  test('a pull request with no ladder shows "Polish 0" and no rounds (FR-16)', async function () {
    await usePolish(this.owner)
    await visit(`${PR}/231/polish`)
    const frame = new PrFrameHarness(ember())

    await frame.selectedTab.should.equal('Polish 0')
    await frame.polishTab.rounds.should.eql([])
    await frame.polishTab.empty.should.equal('No rounds yet. Run polish-once on virtual/pinning.')
    await a11yAuditChecked()
  })

  test('#226, evidence of the group dialog-focus-return, shows the Coder insights hint with a link (FR-24)', async function () {
    await usePolish(this.owner)
    await visit(`${PR}/226/polish`)
    const tab = new PrFrameHarness(ember()).polishTab

    await tab.hint.should.equal(
      'Coder insights: this pull request is in a group that came back in 3 other pull requests. A dialog does not return the focus',
    )
    await tab.hintLink.should.equal('https://github.com/joegaudet/ember-lattice/pull/210')
    await a11yAuditChecked()
  })

  test('a pull request in no group shows no hint (FR-24)', async function () {
    await usePolish(this.owner)
    await visit(`${PR}/229/polish`)

    await new PrFrameHarness(ember()).polishTab.hint.should.equal('')
    await a11yAuditChecked()
  })

  test('"Run a round" copies /polish-once pr=226 and a toast says "Copied" (FR-27)', async function () {
    await usePolish(this.owner)
    const writes = fakeClipboard(this.owner)
    await visit(`${PR}/226/polish`)

    await new PrFrameHarness(ember()).polishTab.runRound()

    await value(() => writes).should.eql(['/polish-once pr=226'])
    await value(() => new ToasterHarness().titles).should.eql(['Copied'])
    await a11yAuditChecked()
  })

  test('a pull request with no ladder also has "Run a round" (FR-27)', async function () {
    await usePolish(this.owner)
    const writes = fakeClipboard(this.owner)
    await visit(`${PR}/231/polish`)

    await new PrFrameHarness(ember()).polishTab.runRound()

    await value(() => writes).should.eql(['/polish-once pr=231'])
    await a11yAuditChecked()
  })

  test('when the copy fails, a toast says that Kiln could not copy the command (FR-27)', async function () {
    await usePolish(this.owner)
    ;(this.owner.lookup('service:clipboard') as ClipboardService).use(() =>
      Promise.reject(new DOMException('The document does not have focus.', 'NotAllowedError')),
    )
    await visit(`${PR}/226/polish`)

    await new PrFrameHarness(ember()).polishTab.runRound()

    await value(() => new ToasterHarness().titles).should.eql(['Kiln could not copy the command'])
    await a11yAuditChecked()
  })
})
