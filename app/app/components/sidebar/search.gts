import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { waitForPromise } from '@ember/test-waiters'
import type Owner from '@ember/owner'
import type { ComponentLike } from '@glint/template'
import { Search } from 'lucide'
import { Icon, Kbd } from '@ember-joinery/ember'
import type ShellService from 'kiln/services/shell'

type Panel = ComponentLike<{
  Args: { open: boolean; onOpenChange: (open: boolean) => void }
}>

/**
 * The search field of the sidebar (board Sidebar). A press, or ⌘K anywhere, opens the search
 * dialog. The dialog loads on the first open, so the scripts of the page stay in NFR-1.
 */
export default class SidebarSearch extends Component {
  @service declare shell: ShellService

  @tracked open = false
  @tracked Panel: Panel | null = null

  constructor(owner: Owner, args: object) {
    super(owner, args)
    this.shell.openSearch = this.show
  }

  override willDestroy(): void {
    super.willDestroy()
    if (this.shell.openSearch === this.show) this.shell.openSearch = null
  }

  setOpen = (open: boolean): void => {
    this.open = open
  }

  show = (): Promise<void> =>
    waitForPromise(
      (async () => {
        this.Panel ??= (await import('kiln/components/bar-search-panel')).default
        this.open = true
      })(),
    )

  <template>
    {{! A button that looks like the field of the board: the field itself is in the dialog. }}
    <button
      type='button'
      class='kiln-search-field'
      aria-keyshortcuts='Meta+K Control+K'
      data-test-kiln-search
      {{on 'click' this.show}}
    >
      <Icon @icon={{Search}} @size={{15}} />
      <span class='kiln-search-placeholder'>Search pull requests</span>
      <Kbd>⌘K</Kbd>
    </button>
    {{#if this.Panel}}
      <this.Panel @open={{this.open}} @onOpenChange={{this.setOpen}} />
    {{/if}}
  </template>
}
