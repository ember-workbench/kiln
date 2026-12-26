import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { settled, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DialogHarness, DropdownMenuHarness } from '@ember-joinery/test-support'
import {
  OfflineHarness,
  ShellHarness,
  StackListHarness,
  UpdatePromptHarness,
} from '@kiln/test-support'
import { SKIP_WAITING } from '@kiln/web/build'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { fakePwa, startPwa } from 'kiln/tests/helpers/pwa'
import { startWeb, webPage } from 'kiln/tests/helpers/web'
import { value } from 'kiln/tests/helpers/value'

const GITHUB = 'https://api.github.com'

/** A page of the PWA that opens with a stored sign-in and no network. */
async function storedSignIn() {
  const page = webPage()
  await page.store.seal('ghr_0')
  page.network = false
  return page
}

module('Acceptance | the PWA installs, and its shell works offline (FR-4)', function (hooks) {
  setupApplicationTest(hooks)

  test('a new release shows "A new version of Kiln is ready", and Reload moves to it', async function () {
    const pwa = fakePwa()
    await startPwa(this.owner, pwa)
    await startWeb(this.owner, webPage({ callback: true }))
    await visit('/')
    const prompt = new UpdatePromptHarness(ember())
    // No prompt before a release.
    await prompt.should.be.absent()

    const next = pwa.container.registration.update()
    await settled()

    await prompt.text.should.equal('A new version of Kiln is ready.')
    await a11yAuditChecked()
    await prompt.reload()
    await value(() => next.messages).should.eql([SKIP_WAITING])
    // The page waits until the new version takes over.
    await value(() => pwa.reloads).should.equal(0)
    pwa.container.takeOver()
    await value(() => pwa.reloads).should.equal(1)
  })

  test('opened with no network, the shell shows the message and no pull request data', async function () {
    const page = await storedSignIn()
    await startPwa(this.owner, fakePwa({ online: false }))
    await startWeb(this.owner, page)

    await visit('/')

    await new ShellHarness(ember()).brand.should.equal('Kiln')
    const offline = new OfflineHarness(ember())
    await offline.title.should.equal('No network')
    await offline.description.should.equal('Kiln shows your stacks when the network comes back.')
    await new StackListHarness(ember()).should.be.absent()
    // No data from GitHub.
    await value(() => page.calls.filter(url => url.startsWith(GITHUB))).should.eql([])
    await a11yAuditChecked()
  })

  test('when the network comes back, Kiln signs in again and shows the list', async function () {
    const page = await storedSignIn()
    const pwa = fakePwa({ online: false })
    await startPwa(this.owner, pwa)
    await startWeb(this.owner, page)
    await visit('/?view=cards')

    page.network = true
    pwa.goOnline()
    await settled()

    const list = new StackListHarness(ember())
    await list.cards.label.should.equal('Lattice plan')
    await new OfflineHarness(ember()).should.be.absent()
    await a11yAuditChecked()
  })

  test('a server that does not answer shows the same message, and Try again signs in', async function () {
    const page = await storedSignIn()
    await startPwa(this.owner, fakePwa({ online: true }))
    await startWeb(this.owner, page)
    await visit('/?view=cards')
    const offline = new OfflineHarness(ember())
    await offline.title.should.equal('No network')

    page.network = true
    await offline.tryAgain()
    await settled()

    await new StackListHarness(ember()).cards.label.should.equal('Lattice plan')
    await offline.should.be.absent()
  })

  test('on iOS, Install Kiln in the account menu shows the steps of Safari', async function () {
    await startPwa(this.owner, fakePwa({ ios: true }))
    await startWeb(this.owner, webPage({ callback: true }))
    await visit('/')
    const menu = new DropdownMenuHarness('account')
    await menu.open()
    await value(() => menu.items).should.eql(['Connections', 'Install Kiln', 'Sign out'])

    await menu.select('Install Kiln')

    const dialog = new DialogHarness('install')
    await value(() => dialog.isOpen).should.be.true()
    await value(() => dialog.label).should.equal('Install Kiln')
    await value(() => dialog.descriptionText).should.equal('Tap Share, then Add to Home Screen.')
    // The focus moves into the dialog.
    await value(() => dialog.hasFocus).should.be.true()
    await a11yAuditChecked(dialog.content!)
    await dialog.close()
    await value(() => dialog.isOpen).should.be.false()
  })

  test('the app on the home screen has no Install item', async function () {
    await startPwa(this.owner, fakePwa({ ios: true, standalone: true }))
    await startWeb(this.owner, webPage({ callback: true }))
    await visit('/')
    const menu = new DropdownMenuHarness('account')

    await menu.open()

    await value(() => menu.items).should.eql(['Connections', 'Sign out'])
    await menu.close()
  })

  test('in Chromium, Install Kiln shows the prompt of the browser, one time', async function () {
    const pwa = fakePwa()
    await startPwa(this.owner, pwa)
    await startWeb(this.owner, webPage({ callback: true }))
    await visit('/')
    const offer = pwa.offerInstall()
    await settled()
    // The browser does not show its own bar.
    await value(() => offer.defaultPrevented).should.be.true()
    const menu = new DropdownMenuHarness('account')
    await menu.open()
    await value(() => menu.items).should.eql(['Connections', 'Install Kiln', 'Sign out'])

    await menu.select('Install Kiln')
    await settled()

    await value(() => offer.prompts).should.equal(1)
    await menu.open()
    await value(() => menu.items).should.eql(['Connections', 'Sign out'])
    await menu.close()
  })
})
