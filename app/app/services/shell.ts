import Service from '@ember/service'
import { tracked } from '@glimmer/tracking'
import { waitForPromise } from '@ember/test-waiters'
import type { ComponentLike } from '@glint/template'

/** The search dialog of the pull requests. It loads on the first open (NFR-1). */
type SearchPanel = ComponentLike<{
  Args: { open: boolean; onOpenChange: (open: boolean) => void }
}>

/** True when the key goes to a text field: there ⌘B is bold (the Scribe editors), not the sidebar. */
const typing = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

/**
 * The state of the three panes (board Main): the sidebar and the inspector show or hide. ⌘B
 * (Ctrl+B) hides and shows the sidebar. A page puts its inspector into the slot of the shell
 * (`ShellInspector`), so the inspector is a pane beside the centre and not inside it.
 */
export default class ShellService extends Service {
  @tracked sidebarHidden = false
  @tracked inspectorHidden = false

  /**
   * True when the application frame renders the slot of the inspector. A story renders a page
   * with no frame: then the inspector stays in place.
   */
  framed = false

  /** The slot of the inspector. The frame adds it as the last pane of the shell grid. */
  readonly inspectorSlot: HTMLElement = Object.assign(document.createElement('div'), {
    className: 'kiln-inspector-slot',
  })

  /** The pages that keep ⌘K for their own palette, for example the issues page (FR-22). */
  #keyClaims = 0

  /** A page with its own palette on ⌘K claims the keys while it shows. Returns the claim. */
  claimSearchKey(claim: boolean): boolean {
    if (claim) this.#keyClaims++
    return claim
  }

  releaseSearchKey(claim: boolean): void {
    if (claim) this.#keyClaims--
  }

  /** The search dialog, after its first open. The frame renders it, also with no sidebar. */
  @tracked SearchPanel: SearchPanel | null = null
  @tracked searchOpen = false

  /** Opens the search (the field of the sidebar, or ⌘K). The dialog loads on the first open. */
  openSearch = (): Promise<void> =>
    waitForPromise(
      (async () => {
        this.SearchPanel ??= (await import('kiln/components/bar-search-panel')).default
        this.searchOpen = true
      })(),
    )

  setSearchOpen = (open: boolean): void => {
    this.searchOpen = open
  }

  toggleSidebar = (): void => {
    this.sidebarHidden = !this.sidebarHidden
  }

  toggleInspector = (): void => {
    this.inspectorHidden = !this.inspectorHidden
  }

  /**
   * ⌘B or Ctrl+B outside a text field hides or shows the sidebar. ⌘K or Ctrl+K opens the search,
   * but not while a page claims the keys for its palette (the issues page, Kiln Tracker FR-22).
   */
  keydown = (event: KeyboardEvent): void => {
    const key = event.key.toLowerCase()
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
    if (key === 'b' && !typing(event.target)) {
      event.preventDefault()
      this.toggleSidebar()
    } else if (key === 'k' && !event.defaultPrevented && this.#keyClaims === 0) {
      event.preventDefault()
      void this.openSearch()
    }
  }
}

declare module '@ember/service' {
  interface Registry {
    shell: ShellService
  }
}
