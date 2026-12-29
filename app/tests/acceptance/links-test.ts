import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { settled, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { GridHarness } from '@ember-lattice/test-support'
import { DialogHarness } from '@ember-joinery/test-support'
import {
  FakeHost,
  linksAnswer,
  listAnswer,
  listNode,
  PWA,
  restackAnswer,
  stack12Nodes,
} from '@kiln/host'
import type { ListNode } from '@kiln/github'
import { LinksDialogHarness, StackListHarness } from '@kiln/test-support'
import { callsOf, fakeClipboard, fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const PLAN = 'https://claude.ai/artifact/LatticePlan'
const tree = () => GridHarness.named(ember(), 'Created pull requests', [], 'treegrid')
/** Behind the modal dialog the page is inert: the audit reads the content of the dialog. */
const dialogContent = () => new DialogHarness('links').content!

/** Stack #12, and the pull requests of the gap marks. */
function nodes(...more: ListNode[]): ListNode[] {
  return [...stack12Nodes(), ...more]
}

module('Acceptance | the links to the issues and the plan (FR-7)', function (hooks) {
  setupApplicationTest(hooks)

  test('#226 with "Fixes LAT-42" has the chips LAT-42, WI-8 and ADR-0003, and the stack has its plan line', async function () {
    const host = fakeHost()
    await startKiln(this.owner, host)

    await visit('/?view=cards')

    const list = new StackListHarness(ember())
    await list.cards.chips(226).should.eql(['LAT-42', 'WI-8', 'ADR-0003'])
    await list.cards.chips(224).should.eql(['LAT-41', 'WI-7'])
    await list.cards.chips(231).should.eql(['No issue'])
    await list.cards.planLine.should.equal('Plan: Lattice plan WI-7, WI-8 · Project')
    await a11yAuditChecked()
    // One more query for the links of the repo, then the ladders of its heads (FR-14). This reads
    // the fake, not the page.
    await value(() => callsOf(host)).should.eql([
      'KilnList joegaudet',
      'KilnFirstList joegaudet',
      'KilnRestack joegaudet',
      'KilnLinks joegaudet',
      'KilnLadders joegaudet',
    ])
  })

  test('a chip opens the links dialog, with the issue, the work item, the ADR and the project', async function () {
    await startKiln(this.owner)
    const writes = fakeClipboard(this.owner)
    await visit('/?view=cards')

    await new StackListHarness(ember()).cards.openLinks(226)

    const dialog = new LinksDialogHarness(ember())
    await dialog.title.should.equal('#226 Port the virtualizer test file')
    await dialog.hint.should.equal('joegaudet/ember-lattice · Stack #12, 2/4')
    await dialog.rows.should.eql([
      ['Issue', 'LAT-42 from the description: "Fixes LAT-42"'],
      ['Work item', 'WI-8 Port the virtualizer tests in the PRD Lattice plan'],
      ['Covers', 'FR-3, NFR-1'],
      ['Decisions', 'DEC-2'],
      ['ADRs', 'ADR-0003 Port the tests first'],
      ['Project', 'Lattice in Linear ↗'],
    ])
    await a11yAuditChecked(dialogContent())

    await dialog.press('Copy as Markdown')

    await value(() => writes.length).should.equal(1)
    await value(() => writes[0]).should.match(/^### #226 Port the virtualizer test file\n/)
    await dialog.status.should.equal('Copied the links as Markdown.')
    await dialog.close()
    await dialog.isOpen.should.be.false()
  })

  test('the desktop app opens no link out of github.com: it copies the link of WI-8', async function () {
    await startKiln(this.owner)
    const writes = fakeClipboard(this.owner)
    await visit('/?view=cards')
    await new StackListHarness(ember()).cards.openLinks(226)
    const dialog = new LinksDialogHarness(ember())

    await dialog.linkOf('LAT-42').should.equal(null)
    await dialog.press('Copy the link of WI-8')

    await value(() => writes).should.eql([`${PLAN}#WI-8`])
    await dialog.status.should.equal('Copied the link of WI-8.')
  })

  test('the PWA opens the plan at WI-8, and the issue, in a new tab', async function () {
    await startKiln(
      this.owner,
      new FakeHost({ capabilities: PWA, accounts: [{ login: 'joegaudet', source: 'app' }] })
        .respond('KilnList', listAnswer(stack12Nodes()))
        .respond('KilnRestack', restackAnswer())
        .respond('KilnLinks', linksAnswer()),
    )
    await visit('/?view=cards')
    await new StackListHarness(ember()).cards.openLinks(226)
    const dialog = new LinksDialogHarness(ember())

    await dialog.linkOf('Open WI-8').should.equal(`${PLAN}#WI-8`)
    await dialog.linkOf('LAT-42').should.equal('https://linear.app/workbench/issue/LAT-42')
    await dialog.linkOf('Lattice plan').should.equal(PLAN)
  })

  test('a branch feat/ABC-12-cache, where ABC is the key of no links file, has the mark No issue', async function () {
    const cache = listNode({ number: 240, headRefName: 'feat/ABC-12-cache', body: 'Fixes ABC-12' })
    await startKiln(this.owner, fakeHost(nodes(cache)))
    await visit('/?view=cards')
    const list = new StackListHarness(ember())

    await list.chipsOf(240).should.eql(['No issue'])
    await list.openLinksOf(240)

    const dialog = new LinksDialogHarness(ember())
    await dialog.gap.should.equal(
      'This pull request names no issue. Linear links a pull request to an issue when the branch name or the title has the issue ID, or when the description has a magic word and the ID, for example Fixes LAT-42.',
    )
    await dialog
      .linkOf('Edit on GitHub')
      .should.equal('https://github.com/joegaudet/ember-lattice/pull/240')
    await a11yAuditChecked(dialogContent())
  })

  test('an issue that no work item has gets the mark Not in a plan', async function () {
    const later = listNode({ number: 241, title: 'LAT-99 Sort the rows' })
    await startKiln(this.owner, fakeHost(nodes(later)))
    await visit('/?view=cards')
    const list = new StackListHarness(ember())

    await list.chipsOf(241).should.eql(['LAT-99', 'Not in a plan'])
    await list.openLinksOf(241)

    const dialog = new LinksDialogHarness(ember())
    await dialog.gap.should.equal('No work item of the knowledge base has the issue LAT-99.')
    await dialog.rows.should.eql([['Issue', 'LAT-99 from the title']])
  })

  test('a repo with no links.json gives each of its pull requests the mark No knowledge base', async function () {
    const kiln = listNode({
      number: 7,
      repository: { nameWithOwner: 'joegaudet/kiln' },
      body: 'Fixes LAT-42',
    })
    await startKiln(this.owner, fakeHost(nodes(kiln)))
    await visit('/?view=cards')
    const list = new StackListHarness(ember())

    await list.chipsOf(7).should.eql(['LAT-42', 'No knowledge base'])
    await list.openLinksOf(7)

    const dialog = new LinksDialogHarness(ember())
    await dialog.gap.should.equal(
      'joegaudet/kiln has no knowledge base, so Kiln has no links file to read.',
    )
    await a11yAuditChecked(dialogContent())
  })

  // Board Stacks: the Tree writes the issue and the work items as plain words, with no ADR.
  test('the Tree leads with the plan of a group, and each row has its issue as words', async function () {
    await startKiln(this.owner)
    await visit('/')

    // The work items are in the panel: stacks-shell-test.ts reads them there.
    await tree()
      .cell(0, 'pr')
      .text.should.match(/^Lattice plan\s+ember-lattice, stack #12 into main$/)
    await tree()
      .cell(3, 'pr')
      .text.should.match(/#226, LAT-42,\s+2 of 4\s*$/)
    await a11yAuditChecked()
  })

  test('the list reads the links again after 15 minutes, and with Refresh (NFR-6)', async function () {
    const { host, clock } = await startKiln(this.owner)
    await visit('/')
    const links = () => callsOf(host).filter(call => call.startsWith('KilnLinks')).length

    for (let minute = 1; minute < 15; minute++) {
      clock.tick(60_000)
      await settled()
    }
    // A refresh of the timer does not read the links.
    await value(links).should.equal(1)
    clock.tick(60_000)
    await settled()
    // After 15 minutes, the list reads the links again.
    await value(links).should.equal(2)
    await new StackListHarness(ember()).refresh()
    // Refresh reads the links again.
    await value(links).should.equal(3)
  })
})
