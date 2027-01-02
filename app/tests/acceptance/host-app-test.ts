// Kiln in a host app: the host app gives the service `kiln-host`. It signs the person in, and its
// server adds the tokens. So Kiln has no sign-in, and it changes nothing of the page outside it.
import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, settled, triggerKeyEvent, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DropdownMenuHarness } from '@ember-joinery/test-support'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { MemoryTeamSource, type KilnHost } from '@kiln/host'
import {
  ConnectionsHarness,
  ShellHarness,
  SidebarHarness,
  StackListHarness,
} from '@kiln/test-support'
import type ClockService from 'kiln/services/clock'
import { memoryStorage, type default as PreferencesService } from 'kiln/services/preferences'
import type TrackerService from 'kiln/services/tracker'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'
import { webPage } from 'kiln/tests/helpers/web'

module('Acceptance | Kiln in a host app', function (hooks) {
  setupApplicationTest(hooks)

  /** The requests through the host app, and the requests that do not use it. */
  let calls: string[]
  let direct: string[]
  let app: { -readonly [K in keyof KilnHost]: KilnHost[K] }
  const browserFetch = globalThis.fetch
  let page: ReturnType<typeof webPage>

  hooks.beforeEach(function () {
    calls = []
    direct = []
    globalThis.fetch = (input, init) => {
      direct.push(input instanceof Request ? input.url : String(input))
      return browserFetch(input, init)
    }
    page = webPage()
    app = {
      login: 'joegaudet',
      api: '/api/kiln',
      github: '/api/github',
      fetch: async (url, init) => {
        calls.push(url)
        if (url === '/api/kiln/github/connections')
          return Response.json({ remove: true, disconnect: true })
        if (url.startsWith('/api/github/user/installations'))
          return Response.json({ total_count: 0, installations: [] })
        if (!url.startsWith('/api/github/')) return new Response(null, { status: 404 })
        return page.fetch(url.replace('/api/github', 'https://api.github.com'), init)
      },
    }
    this.owner.register('service:kiln-host', app, { instantiate: false })
    ;(this.owner.lookup('service:clock') as ClockService).use(page.clock)
  })

  hooks.afterEach(function () {
    globalThis.fetch = browserFetch
    document.documentElement.classList.remove('dark')
  })

  test('the list shows at once for the person of the host app, with no sign-in', async function () {
    await visit('/?view=cards')

    await new StackListHarness(ember()).cards.label.should.equal('Lattice plan')
    await new SidebarHarness(ember()).account.should.equal('joegaudet')
    await value(currentURL).should.equal('/?view=cards')
    // Each call goes to the server of the host app.
    await value(() => calls.filter(url => !url.startsWith('/api/'))).should.eql([])
    await value(() => direct).should.eql([])
    await value(() => calls.includes('/api/github/graphql')).should.be.true()
    await a11yAuditChecked()
  })

  test('the account menu has no Sign out: the host app has it', async function () {
    await visit('/')
    const menu = new DropdownMenuHarness('account')
    await menu.open()
    await value(() => menu.items).should.eql(['Connections'])
    await menu.close()
    await a11yAuditChecked()
  })

  test('the title and the theme of the page stay as the host app has them', async function () {
    const title = document.title
    document.documentElement.classList.add('dark')
    const light = memoryStorage()
    light.setItem('kiln.theme', 'light')
    const preferences = this.owner.lookup('service:preferences') as PreferencesService
    preferences.use(light)
    await visit('/')
    await value(() => preferences.dark).should.equal(false)
    await value(() => document.title).should.equal(title)
    await value(() => document.documentElement.classList.contains('dark')).should.be.true()
    await new SidebarHarness(ember()).themeSwitches.should.equal(0)
    await a11yAuditChecked()
  })

  test('nothing of the person stays on the device: the host app has the sign-out', async function () {
    const before = Object.keys(window.localStorage)
    await visit('/')
    const preferences = this.owner.lookup('service:preferences') as PreferencesService
    preferences.markInsightsSeen(['https://github.com/a/private/pull/1'])
    await value(() => Object.keys(window.localStorage)).should.eql(before)
    await a11yAuditChecked()
  })

  test('Kiln measures nothing and has no service worker: the page is of the host app', async function () {
    const started: string[] = []
    for (const name of ['pwa', 'observe', 'metrics'] as const) {
      const service = this.owner.lookup(`service:${name}`) as unknown as { start: () => void }
      service.start = () => void started.push(name)
    }
    await visit('/')
    await value(() => started).should.eql([])
    await a11yAuditChecked()
  })

  test('the connections are for reading, and the link to add one is of the host app', async function () {
    await visit('/settings/connections')
    const connections = new ConnectionsHarness(ember())
    await connections.canDisconnect.should.equal(false)
    await connections.note.should.equal(
      'Kiln runs in a different app here, so it cannot remove a connection or disconnect Kiln. Remove a connection on GitHub with Change repositories on GitHub.',
    )
    await connections.canAdd.should.equal(false)
    await a11yAuditChecked()
  })

  test('the link to add a connection is the install page that the host app gives', async function () {
    app.installUrl = 'https://github.com/apps/host-app/installations/new'
    await visit('/settings/connections')
    await new ConnectionsHarness(ember()).addUrl.should.equal(app.installUrl)
    await a11yAuditChecked()
  })

  test('a key in a part of the host app does nothing in Kiln', async function () {
    await visit('/')
    const shell = new ShellHarness(ember())
    const outside = document.createElement('button')
    document.body.append(outside)
    await triggerKeyEvent(outside, 'keydown', 'B', { ctrlKey: true })
    await shell.sidebarShown.should.equal(true)
    // The host app has the key: its listener stopped the default.
    const claim = (event: Event) => event.preventDefault()
    document.addEventListener('keydown', claim, { capture: true })
    await triggerKeyEvent(document.body, 'keydown', 'B', { ctrlKey: true })
    document.removeEventListener('keydown', claim, { capture: true })
    await shell.sidebarShown.should.equal(true)
    // With the focus on no element, the key is for Kiln.
    await triggerKeyEvent(document.body, 'keydown', 'B', { ctrlKey: true })
    await shell.sidebarShown.should.equal(false)
    outside.remove()
    await a11yAuditChecked()
  })

  test('the connection of the tracker ends with Kiln', async function () {
    await visit('/')
    const source = new MemoryTeamSource(yjsEngine().create(), 'joegaudet')
    let closed = 0
    source.destroy = () => void closed++
    const tracker = this.owner.lookup('service:tracker') as TrackerService
    await tracker.use(source)
    await value(() => closed).should.equal(0)
    tracker.destroy()
    await settled()
    await value(() => closed).should.equal(1)
  })
})
