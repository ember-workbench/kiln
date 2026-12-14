import Component from '@glimmer/component'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { PanelLeft } from 'lucide'
import { Button, Icon } from '@ember-joinery/ember'
import AccountMenu from 'kiln/components/account-menu'
import AccountSwitch from 'kiln/components/account-switch'
import BarSearch from 'kiln/components/bar-search'
import KilnNav from 'kiln/components/kiln-nav'
import RepoPicker from 'kiln/components/repo-picker'
import type HostService from 'kiln/services/host'
import type ShellService from 'kiln/services/shell'

/**
 * The sidebar of the three panes (board Sidebar): the head with the mark, the name and the
 * collapse button, the account, the nav, the repo picker and the search.
 */
export default class KilnSidebar extends Component {
  @service declare host: HostService
  @service declare shell: ShellService

  <template>
    <div class='kiln-sidebar-head'>
      <span class='kiln-brand'>
        <span class='kiln-mark' aria-hidden='true'>K</span>
        <span class='kiln-brand-name' data-test-kiln-brand>Kiln</span>
      </span>
      <Button
        @variant='ghost'
        @size='icon'
        class='kiln-sidebar-collapse'
        aria-label='Hide the sidebar (⌘B)'
        {{on 'click' this.shell.toggleSidebar}}
      ><Icon @icon={{PanelLeft}} @size={{18}} /></Button>
    </div>
    <div class='kiln-sidebar-tools'>
      <AccountSwitch />
      <AccountMenu />
      {{#if this.host.ready}}
        <RepoPicker />
        <BarSearch />
      {{/if}}
    </div>
    <KilnNav />
  </template>
}
