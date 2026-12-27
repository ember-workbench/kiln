import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, settled, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DropdownMenuHarness } from '@ember-joinery/test-support'
import { SidebarHarness, SignInHarness, StackListHarness } from '@kiln/test-support'
import { AUTHORIZE_URL, REVOKE_URL } from '@kiln/web'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { HOUR, ROOT, startWeb, webPage } from 'kiln/tests/helpers/web'
import { value } from 'kiln/tests/helpers/value'

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

module('Acceptance | the sign-in of the PWA (FR-3, NFR-4)', function (hooks) {
  setupApplicationTest(hooks)

  test('with no sign-in, the PWA asks for one and names the server', async function () {
    const page = webPage()
    await startWeb(this.owner, page)

    await visit('/')

    const signIn = new SignInHarness(ember())
    await signIn.title.should.equal('Review stacks of pull requests')
    await signIn.server.should.equal('Server: Hosted (Kiln)')
    await signIn.error.should.equal('')
    // The PWA calls nothing before the click.
    await value(() => page.calls).should.eql([])
    await a11yAuditChecked()
  })

  test('Sign in with GitHub opens the authorize page of the Kiln GitHub App', async function () {
    const page = webPage()
    await startWeb(this.owner, page)
    await visit('/?view=cards')
    const signIn = new SignInHarness(ember())

    await signIn.signIn()
    await settled()

    await value(() => page.moves.length).should.equal(1)
    const url = () => new URL(page.moves[0] ?? ROOT)
    await value(() => `${url().origin}${url().pathname}`).should.equal(AUTHORIZE_URL)
    await value(() => url().searchParams.get('client_id')).should.equal('Iv23liKiln')
    await value(() => url().searchParams.get('redirect_uri')).should.equal(ROOT)
    await signIn.busy.should.be.true()
  })

  test('the callback signs in, and the PWA shows the list of that account at the same route', async function () {
    const page = webPage({ callback: true, route: '/?view=cards' })
    await startWeb(this.owner, page)

    await visit('/')

    const list = new StackListHarness(ember())
    await list.shownView.should.equal('cards')
    await list.cards.label.should.equal('Lattice plan')
    await value(currentURL).should.equal('/?view=cards')
    // The code is not in the URL.
    await value(() => page.url).should.equal(ROOT)
    await new SidebarHarness(ember()).account.should.equal('joegaudet')
    await a11yAuditChecked()
    const menu = new DropdownMenuHarness('account')
    await menu.open()
    await value(() => menu.items).should.eql(['Connections', 'Sign out'])
    // The points are in this menu now, and not at the foot of the sidebar.
    await value(() => menu.labels).should.eql([
      'Signed in as joegaudet',
      '4,988 GitHub points left',
    ])
    await menu.close()
  })

  test('a callback with a state that the page did not make sends nothing to the worker', async function () {
    const page = webPage({ callback: true, wrongState: true })
    await startWeb(this.owner, page)

    await visit('/')

    const signIn = new SignInHarness(ember())
    await signIn.error.should.equal('The sign-in did not come from this page. Sign in again.')
    await value(() => page.serverCalls()).should.eql([])
    await a11yAuditChecked()
  })

  test('Sign out deletes both tokens, and links the page where the user revokes the app', async function () {
    const page = webPage({ callback: true })
    await startWeb(this.owner, page)
    await visit('/')
    const menu = new DropdownMenuHarness('account')
    await menu.open()

    await menu.select('Sign out')
    await settled()

    const signIn = new SignInHarness(ember())
    await signIn.notice.should.equal(
      'You signed out. Kiln deleted its tokens on this device. To remove the access of Kiln too, revoke the Kiln app on GitHub.',
    )
    await signIn.revokeUrl.should.equal(REVOKE_URL)
    await value(() => page.keys.values.size).should.equal(0)
    // No refresh of the list or of the sign-in waits.
    await value(() => page.clock.pending()).should.equal(0)
    await a11yAuditChecked()
  })

  test('a refresh that the worker refuses shows Sign in, and keeps the route', async function () {
    const page = webPage({
      callback: true,
      route: '/?view=cards',
      refresh: () => json({ error: 'bad_refresh_token' }, 401),
    })
    await startWeb(this.owner, page)
    await visit('/')

    page.clock.tick(8 * HOUR - 10 * 60 * 1000)
    await settled()

    const signIn = new SignInHarness(ember())
    await signIn.error.should.equal('Your sign-in ended. Sign in again.')
    await value(currentURL).should.equal('/?view=cards')
    await value(() => page.keys.values.size).should.equal(0)
    await a11yAuditChecked()
  })
})
