import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { Button, Dialog, DropdownMenu } from '@ember-joinery/ember'
import type HostService from 'kiln/services/host'
import type PwaService from 'kiln/services/pwa'

/**
 * The account menu (FR-3, FR-4): the login of the sign-in with the Kiln GitHub App, Install Kiln
 * and Sign out. In the PWA, one sign-in gives one account. On the desktop it shows when the
 * account of the lists signed in with the app (FR-2); an account of gh has no menu. In the demo
 * of the site, it says that the data is recorded, and links to the site and to the app.
 */
export default class AccountMenu extends Component {
  @service declare host: HostService
  @service declare pwa: PwaService

  /** The dialog with the steps of Safari is open. */
  @tracked installSteps = false

  /** The login of the app sign-in, or the account of the demo of the site. */
  get login(): string | null {
    return this.host.appAccount ?? (this.host.demo ? this.host.account : null)
  }

  /** The first letter of the login: the avatar. Kiln loads no image from GitHub (no network). */
  get initial(): string {
    return (this.login ?? '').charAt(0).toUpperCase()
  }

  /** Safari has no install prompt, so iOS gets the steps. Chromium gets its own prompt. */
  install = (): void => {
    if (this.pwa.ios) this.installSteps = true
    else void this.pwa.install()
  }

  setInstallSteps = (open: boolean): void => {
    this.installSteps = open
  }

  signOut = (): void => {
    void this.host.signOut()
  }

  <template>
    {{#if this.login}}
      <div class='kiln-account-menu' data-test-kiln-account-menu>
        <DropdownMenu @name='account' as |m|>
          <Button @variant='outline' @size='sm' class='kiln-account-button' {{m.trigger}}>
            {{! A plain initial: the Joinery Avatar adds its image loader to the scripts of the page
              (NFR-1), and the bar loads no image from GitHub. }}
            <span class='kiln-account-avatar' aria-hidden='true'>{{this.initial}}</span>
            <span data-test-kiln-account-login>{{this.login}}</span>
          </Button>
          <m.Content data-test-kiln-account-content>
            <m.Label>Signed in as {{this.login}}</m.Label>
            <m.Separator />
            {{! The notice of the demo of the site: the boards have no banner, so it is here. }}
            {{#if this.host.demo}}
              <m.Label data-test-kiln-demo-note>This is a demo: recorded data, no calls to GitHub.</m.Label>
              <a href={{this.host.demo.siteUrl}} {{m.item}}>About Kiln</a>
              <a href={{this.host.demo.appUrl}} {{m.item}}>Open Kiln</a>
            {{/if}}
            {{#if this.pwa.installable}}
              <m.Item @onSelect={{this.install}}>Install Kiln</m.Item>
            {{/if}}
            {{#if this.host.appAccount}}
              <m.Item @onSelect={{this.signOut}}>Sign out</m.Item>
            {{/if}}
          </m.Content>
        </DropdownMenu>
        <Dialog
          @name='install'
          @open={{this.installSteps}}
          @onOpenChange={{this.setInstallSteps}}
          as |d|
        >
          <d.Content @showCloseButton={{true}}>
            <d.Header>
              <d.Title>Install Kiln</d.Title>
              <d.Description>Tap Share, then Add to Home Screen.</d.Description>
            </d.Header>
            <ol class='kiln-install-steps'>
              <li>Tap Share in the bar of Safari.</li>
              <li>Tap Add to Home Screen, then Add.</li>
              <li>Open Kiln from its icon on the home screen.</li>
            </ol>
          </d.Content>
        </Dialog>
      </div>
    {{/if}}
  </template>
}
