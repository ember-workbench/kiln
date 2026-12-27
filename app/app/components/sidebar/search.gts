import Component from '@glimmer/component'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { Search } from 'lucide'
import { Icon, Kbd } from '@ember-joinery/ember'
import type ShellService from 'kiln/services/shell'

/**
 * The search field of the sidebar (board Sidebar). A press, or ⌘K anywhere, opens the search
 * dialog. The frame renders the dialog, so ⌘K opens it also when the sidebar is hidden.
 */
export default class SidebarSearch extends Component {
  @service declare shell: ShellService

  <template>
    {{! A button that looks like the field of the board: the field itself is in the dialog. }}
    <button
      type='button'
      class='kiln-search-field'
      aria-keyshortcuts='Meta+K Control+K'
      data-test-kiln-search
      {{on 'click' this.shell.openSearch}}
    >
      <Icon @icon={{Search}} @size={{16}} @strokeWidth={{1.75}} />
      <span class='kiln-search-placeholder'>Search</span>
      <Kbd>⌘K</Kbd>
    </button>
  </template>
}
