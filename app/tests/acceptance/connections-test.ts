import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { AlertDialogHarness, setupToaster } from '@ember-joinery/test-support'
import { DemoStore, serveConnections, type FakeHost } from '@kiln/host'
import {
  AccountMenuContentHarness,
  ConnectionConfirmHarness,
  ConnectionsHarness,
  ShellHarness,
  SidebarHarness,
} from '@kiln/test-support'
import type HostService from 'kiln/services/host'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { value } from 'kiln/tests/helpers/value'

/** Behind the modal dialog the page is inert: the audit reads the content of the dialog. */
const confirmContent = () => new AlertDialogHarness('connection-confirm').content!

const JOE = 'joegaudet 3 repositories Personal account · Installed on 4 December 2026'
const ORG = 'ember-workbench All repositories Organization · Installed on 6 December 2026'

async function openConnections(owner: Parameters<typeof startKiln>[0], host: FakeHost) {
  await startKiln(owner, host)
  await visit('/')
  await new SidebarHarness(ember()).openAccount()
  await new AccountMenuContentHarness(ember()).choose('Connections')
  return new ConnectionsHarness(ember())
}

// The Connections settings (board Connections): the installs of the Kiln GitHub App.
module('Acceptance | Connections', function (hooks) {
  setupApplicationTest(hooks)
  setupToaster(hooks)

  test('the account menu opens the connections: the list, the links and the actions', async function () {
    const page = await openConnections(this.owner, serveConnections(fakeHost(), new DemoStore()))

    await value(currentURL).should.equal('/settings/connections')
    await new ShellHarness(ember()).toolbar.should.equal(
      'Settings / Connections Add a connection ↗',
    )
    await page.heading.should.equal('2 connections')
    await page.connections.should.eql([JOE, ORG])
    await page.addUrl.should.equal('https://github.com/apps/kiln-github/installations/new')
    await page
      .settingsUrl('joegaudet')
      .should.equal('https://github.com/settings/installations/61001')
    await page
      .settingsUrl('ember-workbench')
      .should.equal('https://github.com/organizations/ember-workbench/settings/installations/61002')
    await page.canRemove('ember-workbench').should.equal(true)
    await page.canDisconnect.should.equal(true)
    await page.note.should.equal('')
    await a11yAuditChecked()
  })

  test('Remove asks for a confirm that names the account, and a cancel removes nothing', async function () {
    const host = serveConnections(fakeHost(), new DemoStore())
    const page = await openConnections(this.owner, host)

    await page.remove('ember-workbench')
    const confirm = new ConnectionConfirmHarness(ember())
    await confirm.title.should.equal('Remove the connection to ember-workbench?')
    await confirm.description.should.equal(
      'Kiln can no longer read the repositories of the organization ember-workbench. Their stacks, checks and plans leave the lists of each person in ember-workbench. Only an owner of ember-workbench can add it again.',
    )
    await confirm.action.should.equal('Remove ember-workbench')
    await a11yAuditChecked(confirmContent())
    await confirm.cancel()
    await confirm.count.should.equal(0)
    await page.connections.should.eql([JOE, ORG])
    await value(() => host.serverCalls.filter(call => call.startsWith('POST'))).should.eql([])
  })

  test('a confirmed remove removes the connection, and says so', async function () {
    const host = serveConnections(fakeHost(), new DemoStore())
    const page = await openConnections(this.owner, host)

    await page.remove('ember-workbench')
    await new ConnectionConfirmHarness(ember()).confirm()
    await page.connections.should.eql([JOE])
    await page.heading.should.equal('1 connection')
    await page.notice.should.equal('Removed the connection to ember-workbench.')
    await value(() => host.serverCalls.at(-1)).should.equal(
      'POST /github/installations/61002/remove',
    )
    await a11yAuditChecked()
  })

  test('a refused remove shows the error in the confirm, and keeps the connection', async function () {
    const host = serveConnections(fakeHost(), new DemoStore()).serve(
      'POST',
      '/github/installations/61002/remove',
      403,
      { error: 'Only an admin of ember-workbench can remove this connection' },
    )
    const page = await openConnections(this.owner, host)

    await page.remove('ember-workbench')
    const confirm = new ConnectionConfirmHarness(ember())
    await confirm.confirm()
    await confirm.error.should.equal('Only an admin of ember-workbench can remove this connection')
    await confirm.action.should.equal('Try again')
    await a11yAuditChecked(confirmContent())
    await confirm.cancel()
    await page.connections.should.eql([JOE, ORG])
  })

  test('Disconnect Kiln asks for a confirm, then signs out', async function () {
    const host = serveConnections(fakeHost(), new DemoStore())
    const page = await openConnections(this.owner, host)

    await page.disconnect()
    const confirm = new ConnectionConfirmHarness(ember())
    await confirm.title.should.equal('Disconnect Kiln from GitHub?')
    await confirm.description.should.equal(
      'GitHub removes the permission of Kiln to act for your account joegaudet. Kiln signs you out of each Kiln app, also the desktop app, and stops each list, review and merge for you until you sign in again.',
    )
    await confirm.confirm()
    await value(() => host.serverCalls.at(-1)).should.equal('POST /github/disconnect')
    const hosts = this.owner.lookup('service:host') as HostService
    await value(() => hosts.signedOut).should.equal(true)
  })

  test('with no private key on the server, Remove does not show and the page says why', async function () {
    const host = serveConnections(fakeHost(), new DemoStore(), { remove: false })
    const page = await openConnections(this.owner, host)

    await page.canRemove('joegaudet').should.equal(false)
    await page.note.should.equal(
      'The Kiln server has no private key of the Kiln GitHub App, so Kiln cannot remove a connection. Remove it on GitHub with Change repositories on GitHub.',
    )
    await page.canDisconnect.should.equal(true)
    await a11yAuditChecked()
  })

  test('with no Kiln server, the page has no Remove and no Disconnect, and says why', async function () {
    const host = serveConnections(fakeHost(), new DemoStore(), { server: false })
    const page = await openConnections(this.owner, host)

    await page.connections.should.eql([JOE, ORG])
    await page.canRemove('joegaudet').should.equal(false)
    await page.canDisconnect.should.equal(false)
    await page.note.should.equal(
      'This build of Kiln has no Kiln server, so it cannot remove a connection or disconnect Kiln. Remove a connection on GitHub with Change repositories on GitHub.',
    )
  })

  test('a failed read shows the error, and Try again reads again', async function () {
    const host = fakeHost().respond(
      'GET /user/installations?per_page=100&page=1',
      new Error('GitHub answered 403'),
    )
    const page = await openConnections(this.owner, host)

    await page.error.should.equal(
      'Kiln cannot read the connections of the Kiln GitHub App. GitHub answered 403',
    )
    await a11yAuditChecked()
    serveConnections(host, new DemoStore())
    await page.tryAgain()
    await page.connections.should.eql([JOE, ORG])
  })
})
