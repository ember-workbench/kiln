import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { settled, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DropdownMenuHarness } from '@ember-joinery/test-support'
import { GitHubError, type ListNode, GitHubErrorKind } from '@kiln/github'
import {
  laddersAnswer,
  linksAnswer,
  listAnswer,
  listNode,
  stack12Nodes,
  type FakeHost,
} from '@kiln/host'
import {
  AccountMenuContentHarness,
  ShellHarness,
  SidebarHarness,
  StackListHarness,
} from '@kiln/test-support'
import { callsOf, fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

/** The first read gives stack #12. Each later read gives `later`, or throws it. */
function hostThatChanges(later: ListNode[] | Error) {
  let reads = 0
  return fakeHost().respond('KilnList', () => {
    reads++
    if (reads === 1) return listAnswer(stack12Nodes())
    if (later instanceof Error) throw later
    return listAnswer(later)
  })
}

/** A host whose answers say that 90 points or less remain (NFR-6). */
function lowHost() {
  const links = linksAnswer()
  const ladders = laddersAnswer()
  const low = { cost: 1, remaining: 89, resetAt: '2026-12-04T21:00:00Z' }
  return fakeHost()
    .respond('KilnList', listAnswer(stack12Nodes(), { remaining: 90 }))
    .respond('KilnLinks', variables => ({ ...links(variables), rateLimit: low }))
    .respond('KilnLadders', variables => ({ ...ladders(variables), rateLimit: low }))
}

/** Reads the number of list queries that the fake answered. */
const listReads = (host: FakeHost) => () =>
  callsOf(host).filter(call => call.startsWith('KilnList')).length

const withNewPr = () => [...stack12Nodes(), listNode({ number: 41, title: 'Add the docs' })]

module('Acceptance | the refresh of the list (FR-5)', function (hooks) {
  setupApplicationTest(hooks)

  test('Refresh reads the list again', async function () {
    await startKiln(this.owner, hostThatChanges(withNewPr()))
    await visit('/?view=cards')
    const list = new StackListHarness(ember())
    await list.cards.count.should.equal(1)

    await list.refresh()

    await list.cards.count.should.equal(2)
    await a11yAuditChecked()
  })

  // Board Stacks: the foot of the sidebar has the time of the list, and the toolbar does not.
  test('the list says when Kiln read it, in the foot of the sidebar', async function () {
    await startKiln(this.owner)

    await visit('/')

    await new SidebarHarness(ember()).foot.should.match(/Updated \d{1,2}:\d{2}/)
    await new ShellHarness(ember()).toolbar.should.equal(
      'Stacks 4 pull requests Tree Cards Graph Refresh',
    )
  })

  test('the focus of the window reads the list again', async function () {
    await startKiln(this.owner, hostThatChanges(withNewPr()))
    await visit('/?view=cards')

    window.dispatchEvent(new FocusEvent('focus'))
    await settled()

    await new StackListHarness(ember()).cards.count.should.equal(2)
  })

  test('each 60 seconds, the list reads again while the page is visible', async function () {
    const { host, clock } = await startKiln(this.owner, hostThatChanges(withNewPr()))
    await visit('/?view=cards')
    const list = new StackListHarness(ember())

    clock.tick(59_999)
    await settled()
    await list.cards.count.should.equal(1)

    clock.tick(1)
    await settled()
    await list.cards.count.should.equal(2)
    await value(listReads(host)).should.equal(2)
  })

  test('a read that fails keeps the list and says why', async function () {
    await startKiln(
      this.owner,
      hostThatChanges(new GitHubError(GitHubErrorKind.Network, 'GitHub did not answer')),
    )
    await visit('/?view=cards')
    const list = new StackListHarness(ember())

    await list.refresh()

    await list.error.should.equal('The list did not refresh: GitHub did not answer')
    await list.cards.label.should.equal('Lattice plan')
    await a11yAuditChecked()
  })

  test('a first read that fails says why, and Refresh tries again', async function () {
    let reads = 0
    const host = fakeHost().respond('KilnList', () => {
      reads++
      if (reads === 1)
        throw new GitHubError(GitHubErrorKind.Auth, 'Bad credentials', { status: 401 })
      return listAnswer(stack12Nodes())
    })
    await startKiln(this.owner, host)
    await visit('/?view=cards')
    const list = new StackListHarness(ember())
    await list.error.should.equal('Kiln could not read the list: Bad credentials')
    await a11yAuditChecked()

    await list.refresh()

    await list.cards.label.should.equal('Lattice plan')
  })

  // The approved board of the app polish has only the time at the foot: the points are in the menu.
  test('the account menu shows the GitHub points that remain (NFR-6)', async function () {
    await startKiln(this.owner)

    await visit('/')

    // The ladders query comes after the list and the links: its answer is the last one.
    await new SidebarHarness(ember()).openAccount()
    await new AccountMenuContentHarness(ember()).points.should.equal('4,987 GitHub points left')
    // The menu is modal: the page behind it is inert.
    await a11yAuditChecked(new DropdownMenuHarness('account').content!)
  })

  test('with 100 points or less, the timer does not refresh, and Refresh does (NFR-6)', async function () {
    const { host, clock } = await startKiln(this.owner, lowHost())
    await visit('/?view=cards')
    const list = new StackListHarness(ember())
    await list.pointsLow.should.equal('GitHub points are low: refresh by hand')
    await a11yAuditChecked()

    clock.tick(60_000)
    window.dispatchEvent(new FocusEvent('focus'))
    await settled()
    await value(listReads(host)).should.equal(1)

    await list.refresh()

    await value(listReads(host)).should.equal(2)
  })
})
