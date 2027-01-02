// Kiln in a host app: the host app gives the service `kiln-host`. It signs the person in, and its
// server adds the tokens. So Kiln has no sign-in, and it changes nothing of the page outside it.
import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DropdownMenuHarness } from '@ember-joinery/test-support'
import type { KilnHost } from '@kiln/host'
import { SidebarHarness, StackListHarness } from '@kiln/test-support'
import type ClockService from 'kiln/services/clock'
import type HostService from 'kiln/services/host'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'
import { webPage } from 'kiln/tests/helpers/web'

module('Acceptance | Kiln in a host app', function (hooks) {
  setupApplicationTest(hooks)

  let calls: string[]
  let page: ReturnType<typeof webPage>

  hooks.beforeEach(function () {
    calls = []
    page = webPage()
    const app: KilnHost = {
      login: 'joegaudet',
      api: '/api/kiln',
      github: '/api/github',
      fetch: async (url, init) => {
        calls.push(url)
        if (!url.startsWith('/api/github/')) return new Response(null, { status: 404 })
        return page.fetch(url.replace('/api/github', 'https://api.github.com'), init)
      },
    }
    this.owner.register('service:kiln-host', app, { instantiate: false })
    ;(this.owner.lookup('service:clock') as ClockService).use(page.clock)
  })

  hooks.afterEach(function () {
    document.documentElement.classList.remove('dark')
  })

  test('the list shows at once for the person of the host app, with no sign-in', async function () {
    await visit('/?view=cards')

    await new StackListHarness(ember()).cards.label.should.equal('Lattice plan')
    await new SidebarHarness(ember()).account.should.equal('joegaudet')
    await value(currentURL).should.equal('/?view=cards')
    // Each call goes to the server of the host app.
    await value(() => calls.filter(url => !url.startsWith('/api/'))).should.eql([])
    await value(() => calls.includes('/api/github/graphql')).should.be.true()
    await a11yAuditChecked()
  })

  test('the account menu has no Sign out: the host app has it', async function () {
    await visit('/')
    const menu = new DropdownMenuHarness('account')
    await menu.open()
    await value(() => menu.items).should.eql(['Connections'])
    await menu.close()
  })

  test('the title and the theme of the page stay as the host app has them', async function () {
    const title = document.title
    document.documentElement.classList.add('dark')
    await visit('/')
    await value(() => document.title).should.equal(title)
    await value(() => document.documentElement.classList.contains('dark')).should.be.true()
    await new SidebarHarness(ember()).themeSwitches.should.equal(0)
  })

  test('the lists do not stay on the device: the host app has the sign-out', async function () {
    await visit('/')
    const host = this.owner.lookup('service:host') as HostService
    await value(() => host.listCache).should.equal(null)
  })
})
