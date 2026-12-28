import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { settled, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DropdownMenuHarness } from '@ember-joinery/test-support'
import { GitHubError, GitHubErrorKind } from '@kiln/github'
import {
  AccountSwitchHarness,
  GhSignInHarness,
  ShellHarness,
  StackListHarness,
  SidebarHarness,
} from '@kiln/test-support'
import { callsOf, fakeClipboard, fakeHost, startDesktop, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

module('Acceptance | the desktop app (FR-2, NFR-1)', function (hooks) {
  setupApplicationTest(hooks)

  test('the page reads GitHub only through the bridge of the preload script', async function () {
    const { channels, host } = await startDesktop(this.owner)
    await visit('/?view=cards')

    await new StackListHarness(ember()).cards.label.should.equal('Lattice plan')
    await value(() => channels).should.eql([
      'accounts:list',
      'github:graphql',
      'github:graphql',
      'github:graphql',
      'github:graphql',
      'github:graphql',
    ])
    await value(() => callsOf(host)).should.eql([
      'KilnList joegaudet',
      'KilnFirstList joegaudet',
      'KilnRestack joegaudet',
      'KilnLinks joegaudet',
      'KilnLadders joegaudet',
    ])
    await a11yAuditChecked()
  })

  // The three panes have no top bar (D2): the toolbar and the head of the sidebar drag the window.
  test('on macOS, the head of the sidebar keeps room for the traffic lights, and the toolbar drags the window', async function () {
    await startDesktop(this.owner, fakeHost(), 'darwin')
    await visit('/')
    const shell = new ShellHarness(ember())

    await value(() => shell.windowFrame()).should.eql({
      controls: 'start',
      toolbarDrags: true,
      headDrags: true,
      headStart: 78,
    })
    await shell.brand.should.equal('Kiln')
    await a11yAuditChecked()
  })

  test('on Windows and Linux, the controls of the system are over the end of the toolbar', async function () {
    await startDesktop(this.owner, fakeHost(), 'win32')
    await visit('/')

    await value(async () => (await new ShellHarness(ember()).windowFrame()).controls).should.equal(
      'overlay',
    )
    await value(
      async () => (await new ShellHarness(ember()).windowFrame()).toolbarDrags,
    ).should.be.true()
    await a11yAuditChecked()
  })

  test('the PWA has no drag region and no room for window controls', async function () {
    await startKiln(this.owner)
    await visit('/')

    await value(() => new ShellHarness(ember()).windowFrame()).should.eql({
      controls: '',
      toolbarDrags: false,
      headDrags: false,
      headStart: 12,
    })
  })

  test('with no gh account, the page offers gh auth login and the Kiln GitHub App', async function () {
    await startDesktop(this.owner, fakeHost(undefined, []))
    await visit('/')
    const screen = new GhSignInHarness(ember())

    await screen.title.should.equal('Sign in to GitHub')
    await screen.description.should.equal(
      'Sign in with gh auth login, or sign in with the Kiln GitHub App.',
    )
    await screen.offersApp.should.equal(true)
    await screen.userCode.should.equal('')
    await a11yAuditChecked()
  })

  test('with no gh account, the page shows gh auth login, Copy and Check again', async function () {
    const host = fakeHost(undefined, [])
    await startDesktop(this.owner, host)
    const clipboard = fakeClipboard(this.owner)
    await visit('/')
    const screen = new GhSignInHarness(ember())

    await screen.command.should.equal('gh auth login')
    await screen.status.should.equal('')

    await screen.copy()
    await screen.status.should.equal('Kiln copied the command.')
    await value(() => clipboard).should.eql(['gh auth login'])

    await screen.checkAgain()
    await screen.status.should.equal('gh has no github.com account yet.')
    await a11yAuditChecked()

    host.addAccount({ login: 'joegaudet', source: 'gh' })
    await screen.checkAgain()

    await screen.should.be.absent()
    await new StackListHarness(ember()).shownView.should.equal('tree')
    await value(() => callsOf(host)).should.eql([
      'KilnList joegaudet',
      'KilnFirstList joegaudet',
      'KilnRestack joegaudet',
      'KilnLinks joegaudet',
      'KilnLadders joegaudet',
    ])
  })

  test('the sign-in with the Kiln GitHub App shows the code, links GitHub, then loads the list (DEC-25)', async function () {
    const host = fakeHost(undefined, [])
    const { channels } = await startDesktop(this.owner, host)
    const clipboard = fakeClipboard(this.owner)
    await visit('/')
    const screen = new GhSignInHarness(ember())

    await screen.signInWithApp()

    await screen.userCode.should.equal('WDJB-MJHT')
    await screen.githubPage.should.deep.equal({
      href: 'https://github.com/login/device',
      target: '_blank',
    })
    await screen.deviceStatus.should.equal('Kiln waits until you approve the app on GitHub.')
    await a11yAuditChecked()

    await screen.copyCode()
    await screen.deviceStatus.should.equal('Kiln copied the code.')
    await value(() => clipboard).should.eql(['WDJB-MJHT'])

    host.approveDevice('octo-app')
    await settled()

    await screen.should.be.absent()
    await new StackListHarness(ember()).shownView.should.equal('tree')
    await value(() => callsOf(host)).should.eql([
      'KilnList octo-app',
      'KilnFirstList octo-app',
      'KilnRestack octo-app',
      'KilnLinks octo-app',
      'KilnLadders octo-app',
    ])
    await value(() => channels.slice(0, 3)).should.eql([
      'accounts:list',
      'auth:device-start',
      'auth:device-wait',
    ])
    await new SidebarHarness(ember()).openAccount()
    await new AccountSwitchHarness(ember()).accounts.should.deep.equal(['octo-app'])
  })

  test('a sign-in that GitHub stops says why, and offers the app again', async function () {
    const host = fakeHost(undefined, [])
    await startDesktop(this.owner, host)
    await visit('/')
    const screen = new GhSignInHarness(ember())
    await screen.signInWithApp()
    await screen.userCode.should.equal('WDJB-MJHT')

    host.failDevice(new GitHubError(GitHubErrorKind.Auth, 'You did not approve Kiln on GitHub.'))
    await settled()

    await screen.error.should.equal('You did not approve Kiln on GitHub.')
    await screen.userCode.should.equal('')
    await screen.offersApp.should.equal(true)
    await a11yAuditChecked()
  })

  // Rebuild FR-9: given the screen that waits for the user, when GitHub answers expired_token,
  // then the screen shows the step Failed with Start again.
  test('a code that expires shows Failed with Start again, and Start again gives a new code', async function () {
    const host = fakeHost(undefined, [])
    await startDesktop(this.owner, host)
    await visit('/')
    const screen = new GhSignInHarness(ember())
    await screen.appLabel.should.equal('Sign in with the Kiln GitHub App')
    await screen.signInWithApp()
    await screen.userCode.should.equal('WDJB-MJHT')

    // The main process gives this error for expired_token (desktop/src/device-flow.ts).
    host.failDevice(
      new GitHubError(GitHubErrorKind.Auth, 'The code expired. Start the sign-in again.'),
    )
    await settled()

    await screen.error.should.equal('The code expired. Start the sign-in again.')
    await screen.userCode.should.equal('')
    await screen.appLabel.should.equal('Start again')
    await a11yAuditChecked()

    host.deviceCode = { ...host.deviceCode, userCode: 'KQRT-WXYZ' }
    await screen.signInWithApp()

    await screen.userCode.should.equal('KQRT-WXYZ')
    await screen.error.should.equal('')
    await value(() => host.deviceCalls).should.eql(['start', 'wait', 'start', 'wait'])
  })

  test('Cancel stops the sign-in with the app, with no error', async function () {
    const host = fakeHost(undefined, [])
    await startDesktop(this.owner, host)
    await visit('/')
    const screen = new GhSignInHarness(ember())
    await screen.signInWithApp()
    await screen.userCode.should.equal('WDJB-MJHT')

    await screen.cancel()

    await screen.userCode.should.equal('')
    await screen.error.should.equal('')
    await screen.offersApp.should.equal(true)
    await value(() => host.deviceCalls).should.eql(['start', 'wait', 'cancel'])
  })

  test('Sign out of an account of the app deletes its tokens, and gh accounts stay', async function () {
    const host = fakeHost()
    host.addAccount({ login: 'octo-app', source: 'app' })
    await startDesktop(this.owner, host)
    await visit('/')
    const sidebar = new SidebarHarness(ember())
    const switcher = new AccountSwitchHarness(ember())
    const menu = new DropdownMenuHarness('account')
    await menu.open()
    await switcher.accounts.should.deep.equal(['joegaudet', 'octo-app'])
    // A gh account has no Sign out.
    await value(() => menu.items).should.eql(['joegaudet', 'octo-app', 'Connections'])

    await switcher.select('octo-app')
    await sidebar.account.should.equal('octo-app')
    await menu.open()
    await value(() => menu.items).should.eql(['joegaudet', 'octo-app', 'Connections', 'Sign out'])
    await menu.select('Sign out')
    await settled()

    await value(() => host.deviceCalls).should.eql(['sign-out octo-app'])
    await menu.open()
    await switcher.accounts.should.deep.equal(['joegaudet'])
    await switcher.selected.should.equal('joegaudet')
    await menu.close()
    await a11yAuditChecked()
  })

  test('after Sign out of the last account, the screen links the page where the user revokes the app', async function () {
    const host = fakeHost(undefined, [])
    host.addAccount({ login: 'octo-app', source: 'app' })
    await startDesktop(this.owner, host)
    await visit('/')
    const menu = new DropdownMenuHarness('account')
    await menu.open()

    await menu.select('Sign out')
    await settled()

    const screen = new GhSignInHarness(ember())
    await screen.notice.should.equal(
      'You signed out. Kiln deleted its tokens on this computer. To remove the access of Kiln too, revoke the Kiln app on GitHub.',
    )
    await a11yAuditChecked()
  })
})
