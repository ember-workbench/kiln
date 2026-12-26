import Component from '@glimmer/component'
import type Owner from '@ember/owner'
import { service } from '@ember/service'
import { htmlSafe } from '@ember/template'
import { modifier } from 'ember-modifier'
import { AppShell } from '@ember-joinery/ember'
import { BarState, SIDEBAR } from '@kiln/host'
import Sidebar from 'kiln/components/sidebar'
import ShellSeparator from 'kiln/components/shell/separator'
import type HostService from 'kiln/services/host'
import type ShellService from 'kiln/services/shell'
import { removeStaticShell } from 'kiln/static-shell'

interface Signature {
  Blocks: { default: [] }
}

/**
 * The three panes of Kiln (board Main): the sidebar, the centre and the inspector of the page, in
 * the Joinery AppShell with no header and no footer. Each page renders its toolbar in the centre
 * and its inspector with `ShellInspector`. The sidebar is 314 px, and its separator resizes and
 * stows it (TP-13). Kiln has its own toolbar, so the toolbar rail of Joinery 2 is off on each
 * device.
 */
export default class ShellFrame extends Component<Signature> {
  @service declare host: HostService
  @service declare shell: ShellService

  constructor(owner: Owner, args: object) {
    super(owner, args)
    this.shell.framed = true
  }

  override willDestroy(): void {
    super.willDestroy()
    this.shell.framed = false
  }

  get style() {
    return htmlSafe(`--kiln-sidebar-width: ${this.shell.sidebarWidth}px`)
  }

  get sidebarResizing(): boolean {
    return this.shell.sidebarState === BarState.Resizing
  }

  /**
   * Adds the slot of the inspector as the last pane, and listens for ⌘B. The panes of the app
   * now show, so the static shell of index.html goes (board Loading A).
   */
  panes = modifier((element: HTMLElement) => {
    element.append(this.shell.inspectorSlot)
    const doc = element.ownerDocument
    removeStaticShell(doc)
    doc.addEventListener('keydown', this.shell.keydown)
    return () => {
      doc.removeEventListener('keydown', this.shell.keydown)
      this.shell.inspectorSlot.remove()
    }
  })

  <template>
    <div class='kiln-frame'>
      <AppShell
        @layout='alt'
        @toolbar='off'
        class='kiln-shell'
        data-controls={{this.host.titleBarControls}}
        style={{this.style}}
        data-test-kiln-shell
        {{this.panes}}
        as |shell|
      >
        {{#unless this.shell.sidebarHidden}}
          <shell.Sidebar @label='Kiln' class='kiln-sidebar' data-test-kiln-sidebar>
            <div class='kiln-sidebar-inner'><Sidebar /></div>
            <ShellSeparator
              @label='Resize the sidebar'
              @bar='sidebar'
              @value={{this.shell.sidebarWidth}}
              @min={{SIDEBAR.min}}
              @max={{SIDEBAR.max}}
              @resizing={{this.sidebarResizing}}
              @onGrab={{this.shell.grabSidebar}}
              @onDrag={{this.shell.dragSidebar}}
              @onDrop={{this.shell.dropSidebar}}
              @onStep={{this.shell.stepSidebar}}
              @onRestore={{this.shell.restoreSidebar}}
              @onStow={{this.shell.toggleSidebar}}
            />
          </shell.Sidebar>
        {{/unless}}
        <shell.Main class='kiln-main' data-test-kiln-main>{{yield}}</shell.Main>
      </AppShell>
      {{! The search dialog (⌘K) is here, not in the sidebar, so it opens with the sidebar hidden. }}
      {{#if this.shell.SearchPanel}}
        <this.shell.SearchPanel
          @open={{this.shell.searchOpen}}
          @onOpenChange={{this.shell.setSearchOpen}}
        />
      {{/if}}
    </div>
  </template>
}
