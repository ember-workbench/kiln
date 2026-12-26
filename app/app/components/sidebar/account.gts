import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { ChevronDown } from 'lucide'
import { Dialog, DropdownMenu, Icon } from '@ember-joinery/ember'
import type HostService from 'kiln/services/host'
import type PwaService from 'kiln/services/pwa'
import type StackListService from 'kiln/services/stack-list'
import type LiveryService from 'kiln/services/livery'
import { logoSrc } from '@kiln/stacks'

const COUNT = new Intl.NumberFormat('en')

const BrandMark: TOC<{ Args: { logo: string | null; mark: string } }> = <template>
  {{! The logo is an image, never markup: an SVG in an image runs no script (FR-7). }}
  {{#if @logo}}
    <img class='kiln-logo' alt='' src={{@logo}} data-test-kiln-logo />
  {{else}}
    <span class='kiln-mark' aria-hidden='true' data-test-kiln-mark>{{@mark}}</span>
  {{/if}}
</template>

/** The steps of Safari, which has no install prompt (FR-4). */
const InstallSteps: TOC<{ Args: { open: boolean; onOpenChange: (open: boolean) => void } }> =
  <template>
    <Dialog @name='install' @open={{@open}} @onOpenChange={{@onOpenChange}} as |d|>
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
  </template>

/**
 * The head of the sidebar (board Sidebar): the mark, the name of the brand and the account. The
 * button opens the account menu: the accounts of the host to switch between (FR-2), the
 * Connections settings, Install Kiln and Sign out (FR-3, FR-4). In the demo of the site it says that
 * the data is recorded, and links to the site and to the app: the boards have no banner.
 */
export default class SidebarAccount extends Component {
  @service declare host: HostService
  @service declare pwa: PwaService
  @service('stack-list') declare stackList: StackListService
  @service declare livery: LiveryService
  @service declare router: RouterService

  /** The dialog with the steps of Safari is open. */
  @tracked installSteps = false

  /** The name of the brand: the livery of the team (TP-7), or Kiln. */
  get name(): string {
    return this.livery.livery.name
  }

  /** The source of the image of the logo of the livery, or null: the mark shows a letter. */
  get logo(): string | null {
    const { logo } = this.livery.livery
    return logo === null ? null : logoSrc(logo)
  }

  /** The mark: the first letter of the name, on the accent (the livery of the boards). */
  get mark(): string {
    return this.name.charAt(0).toUpperCase()
  }

  /** The account of the lists: the app sign-in, the account of the demo, or the account of gh. */
  get login(): string | null {
    return this.host.appAccount ?? this.host.account
  }

  /** "4,988 GitHub points left" (NFR-6), or an empty text before the first answer. */
  get points(): string {
    const points = this.host.pointsLeft
    return points === null || points === undefined
      ? ''
      : `${COUNT.format(points)} GitHub points left`
  }

  /** The accounts of the desktop to switch between (FR-2). The PWA has one sign-in. */
  get accounts(): string[] {
    if (this.host.host?.capabilities().build !== 'desktop') return []
    return this.host.accounts.map(account => account.login)
  }

  get selected(): string | undefined {
    return this.host.account ?? undefined
  }

  /** A click on the checked item gives no change. Kiln always has one account. */
  select = (login: string): void => {
    if (login !== this.host.account) void this.stackList.useAccount(login)
  }

  /** Safari has no install prompt, so iOS gets the steps. Chromium gets its own prompt. */
  install = (): void => {
    if (this.pwa.ios) this.installSteps = true
    else void this.pwa.install()
  }

  setInstallSteps = (open: boolean): void => {
    this.installSteps = open
  }

  /** The Connections settings: the installs of the Kiln GitHub App. */
  openConnections = (): void => {
    void this.router.transitionTo('connections')
  }

  signOut = (): void => {
    void this.host.signOut()
  }

  <template>
    <DropdownMenu @name='account' as |m|>
      <button type='button' class='kiln-brand' data-test-kiln-account-trigger {{m.trigger}}>
        <BrandMark @logo={{this.logo}} @mark={{this.mark}} />
        <span class='kiln-brand-name' data-test-kiln-brand>{{this.name}}</span>
        {{#if this.login}}
          <span class='kiln-brand-account'><span
              data-test-kiln-account-login
            >{{this.login}}</span><Icon
              @icon={{ChevronDown}}
              @size={{14}}
              @strokeWidth={{1.75}}
            /></span>
        {{/if}}
      </button>
      <m.Content data-test-kiln-account-content>
        {{#if this.login}}
          <m.Label>Signed in as {{this.login}}</m.Label>
        {{/if}}
        {{#if this.points}}
          <m.Label class='kiln-account-points' data-test-kiln-points>{{this.points}}</m.Label>
        {{/if}}
        {{#if this.accounts.length}}
          <m.Separator />
          <m.RadioGroup
            @value={{this.selected}}
            @onValueChange={{this.select}}
            data-test-kiln-account-switch
            as |g|
          >
            {{#each this.accounts as |login|}}
              <g.Item @value={{login}}>{{login}}</g.Item>
            {{/each}}
          </m.RadioGroup>
        {{/if}}
        {{#if this.host.demo}}
          <m.Separator />
          <m.Label data-test-kiln-demo-note>This is a demo: recorded data, no calls to GitHub.</m.Label>
          <a href={{this.host.demo.siteUrl}} {{m.item}}>About Kiln</a>
          <a href={{this.host.demo.appUrl}} {{m.item}}>Open Kiln</a>
        {{/if}}
        {{#if this.login}}
          <m.Separator />
          <m.Item @onSelect={{this.openConnections}}>Connections</m.Item>
        {{/if}}
        {{#if this.pwa.installable}}
          <m.Separator />
          <m.Item @onSelect={{this.install}}>Install Kiln</m.Item>
        {{/if}}
        {{#if this.host.appAccount}}
          <m.Separator />
          <m.Item @onSelect={{this.signOut}}>Sign out</m.Item>
        {{/if}}
      </m.Content>
    </DropdownMenu>
    <InstallSteps @open={{this.installSteps}} @onOpenChange={{this.setInstallSteps}} />
  </template>
}
