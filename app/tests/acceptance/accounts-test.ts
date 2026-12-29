import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { listAnswer, listNode, stack12Nodes } from '@kiln/host'
import { AccountSwitchHarness, StackListHarness, SidebarHarness } from '@kiln/test-support'
import { callsOf, fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

module('Acceptance | the account switch (FR-2)', function (hooks) {
  setupApplicationTest(hooks)

  test('the switch shows each gh account, and the list is for the selected one', async function () {
    const host = fakeHost(stack12Nodes(), ['joegaudet', 'jg-review']).respond(
      'KilnList',
      listAnswer([listNode({ number: 88, title: 'Review this' })], { login: 'jg-review' }),
      'jg-review',
    )
    await startKiln(this.owner, host)
    await visit('/?view=cards')
    const sidebar = new SidebarHarness(ember())
    const accounts = new AccountSwitchHarness(ember())
    const list = new StackListHarness(ember())
    await sidebar.openAccount()
    await accounts.accounts.should.eql(['joegaudet', 'jg-review'])
    await accounts.selected.should.equal('joegaudet')
    await list.cards.label.should.equal('Lattice plan')

    await accounts.select('jg-review')

    await sidebar.account.should.equal('jg-review')
    await list.cards.count.should.equal(1)
    await list.cards.label.should.equal('#88')
    await value(() => callsOf(host).slice(-5)).should.eql([
      'KilnList jg-review',
      'KilnFirstList jg-review',
      'KilnRestack jg-review',
      'KilnLinks jg-review',
      'KilnLadders jg-review',
    ])
    await a11yAuditChecked()
  })
})
