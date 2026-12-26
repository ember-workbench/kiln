import Component from '@glimmer/component'
import type { TOC } from '@ember/component/template-only'
import type Owner from '@ember/owner'
import { service } from '@ember/service'
import { htmlSafe } from '@ember/template'
import { modifier } from 'ember-modifier'
import { on } from '@ember/modifier'
import { waitForPromise } from '@ember/test-waiters'
import { AppShell, Sheet } from '@ember-joinery/ember'
import { BarState, SIDEBAR } from '@kiln/host'
import Sidebar from 'kiln/components/sidebar'
import ShellSeparator from 'kiln/components/shell/separator'
import { watchWidth } from 'kiln/components/stack-list/layout'
import type HostService from 'kiln/services/host'
import type ShellService from 'kiln/services/shell'
import type SidebarService from 'kiln/services/sidebar'
import { removeStaticShell } from 'kiln/static-shell'

interface Signature {
  Blocks: { default: [] }
}

/**
 * The drawer of a phone (FR-24): the sidebar in a Joinery Sheet. The sheet keeps the focus inside,
 * and Escape and the scrim close it. A link in it closes it too.
 */
const Drawer: TOC<{ Args: { shell: ShellService } }> = <template>
  <Sheet @name='menu' @open={{@shell.menuOpen}} @onOpenChange={{@shell.setMenuOpen}} as |sheet|>
    <sheet.Content
      @side='left'
      @showCloseButton={{false}}
      @onCloseAutoFocus={{@shell.returnFocus}}
      class='kiln-sidebar kiln-drawer'
      data-test-kiln-sidebar
      {{on 'click' @shell.choose}}
    >
      <sheet.Title class='kiln-sr-only'>Menu</sheet.Title>
      <sheet.Description class='kiln-sr-only'>The lists, the stacks and the settings.</sheet.Description>
      <nav class='kiln-sidebar-inner' aria-label='Kiln'><Sidebar /></nav>
    </sheet.Content>
  </Sheet>
</template>

/**
 * The three panes of Kiln (board Main): the sidebar, the centre and the inspector of the page, in
 * the Joinery AppShell with no header and no footer. Each page renders its toolbar in the centre
 * and its inspector with `ShellInspector`. The sidebar is 314 px, and its separator resizes and
 * stows it (TP-13). Under 600 px the page shows first, and the sidebar is a drawer (FR-24). Kiln
 * has its own toolbar, so the toolbar rail of Joinery 2 is off on each device.
 */
export default class ShellFrame extends Component<Signature> {
  @service declare host: HostService
  @service declare shell: ShellService
  @service declare sidebar: SidebarService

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

  /** On a phone the drawer is closed at first, and the page needs what the sidebar reads. */
  readClosed = modifier(
    (_element: HTMLElement, [phone, account]: [boolean, string | null | undefined]) => {
      // After a tick: the reads must not make the modifier run again.
      if (phone && account) void waitForPromise(Promise.resolve().then(() => this.sidebar.read()))
    },
  )

  <template>
    <div
      class='kiln-frame'
      {{watchWidth this.shell.setWidth}}
      {{this.readClosed this.shell.phone this.host.account}}
    >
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
        {{#if this.shell.phone}}
          <Drawer @shell={{this.shell}} />
        {{else}}{{#unless this.shell.sidebarHidden}}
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
          {{/unless}}{{/if}}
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
