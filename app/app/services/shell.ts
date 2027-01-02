import Service from '@ember/service'
import type Owner from '@ember/owner'
import { registerDestructor } from '@ember/destroyable'
import { tracked } from '@glimmer/tracking'
import { waitForPromise } from '@ember/test-waiters'
import type { ComponentLike } from '@glint/template'
import { machine } from '@switchyard-ts/ember'
import { BarState, INSPECTOR, ShellBars } from '@kiln/host'
import { PHONE_MAX } from 'kiln/components/stack-list/layout'
import { isHostKey, kilnHostOf } from 'kiln/kiln-host'

/** The search dialog of the pull requests. It loads on the first open (NFR-1). */
type SearchPanel = ComponentLike<{
  Args: { open: boolean; onOpenChange: (open: boolean) => void }
}>

/** True when the key goes to a text field: there ⌘B is bold (the Scribe editors), not the sidebar. */
const typing = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

/**
 * The state of the three panes (board Main): the side bars show, resize or stow (TP-13). The
 * statechart `ShellBars` of `@kiln/host` holds them, with a region for each bar. ⌘B (Ctrl+B)
 * stows and shows the sidebar. A page puts its inspector into the slot of the shell
 * (`ShellInspector`), so the inspector is a pane beside the centre and not inside it.
 */
export default class ShellService extends Service {
  /** The side bars. The machine stops when the service goes. */
  bars = machine(this, new ShellBars())

  // The templates read these copies of the machine. The machine lives in `@kiln/host`, so its
  // fields are not tracked, and each transition copies them here.
  @tracked sidebarState: BarState = BarState.Shown
  @tracked inspectorState: BarState = BarState.Shown
  @tracked sidebarWidth: number = this.bars.sidebarWidth
  /** The width that the user gave the inspector, or null for the width of the page. */
  @tracked inspectorWidth: number | null = null

  constructor(owner: Owner) {
    super(owner)
    const stop = this.bars.subscribe(bars => {
      this.sidebarState = bars.state.sidebar
      this.inspectorState = bars.state.inspector
      this.sidebarWidth = bars.sidebarWidth
      this.inspectorWidth = bars.inspectorWidth
    })
    registerDestructor(this, stop)
  }

  get sidebarHidden(): boolean {
    return this.sidebarState === BarState.Stowed
  }

  get inspectorHidden(): boolean {
    return this.inspectorState === BarState.Stowed
  }

  /**
   * True when the application frame renders the slot of the inspector. A story renders a page
   * with no frame: then the inspector stays in place.
   */
  framed = false

  /** The slot of the inspector. The frame adds it as the last pane of the shell grid. */
  readonly inspectorSlot: HTMLElement = Object.assign(document.createElement('div'), {
    className: 'kiln-inspector-slot',
  })

  /** The host app, when Kiln runs inside one: it has its own keys. */
  #app = kilnHostOf(this)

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
        // The dialog of the search takes the place of the drawer on a phone.
        this.closeMenu()
      })(),
    )

  setSearchOpen = (open: boolean): void => {
    this.searchOpen = open
  }

  // ---- The drawer of a phone (FR-24) ----

  /** True under 600 CSS px of the frame. The first guess is the window, until the frame reports. */
  @tracked phone: boolean = window.innerWidth < PHONE_MAX

  /** True while the drawer of the sidebar is open. Only a phone has the drawer. */
  @tracked menuOpen = false

  /** The button of the toolbar that opens the drawer. */
  #menuButton: HTMLElement | null = null
  /** A choice in the drawer opens a page with another toolbar: its button takes the focus. */
  #focusNext = false

  setWidth = (width: number): void => {
    const phone = width < PHONE_MAX
    if (phone === this.phone) return
    this.phone = phone
    this.menuOpen = false
  }

  /** The toolbar gives its button, and takes it back when the page goes. */
  registerMenu(button: HTMLElement): () => void {
    this.#menuButton = button
    // The browser gives the focus to the body when the last toolbar goes with its button.
    const { activeElement, body } = button.ownerDocument
    if (this.#focusNext && (activeElement === null || activeElement === body)) button.focus()
    this.#focusNext = false
    return () => {
      if (this.#menuButton === button) this.#menuButton = null
    }
  }

  setMenuOpen = (open: boolean): void => {
    this.menuOpen = open
  }

  closeMenu = (): void => this.setMenuOpen(false)

  /** A link in the drawer closes it, also the link of the page that shows now. */
  choose = (event: Event): void => {
    if (!(event.target as Element).closest('a[href]')) return
    this.#focusNext = true
    this.closeMenu()
  }

  /** The focus goes back to the button. The search of the drawer keeps its own focus. */
  returnFocus = (event: Event): void => {
    event.preventDefault()
    if (!this.searchOpen) this.#menuButton?.focus()
  }

  /** ⌘B, and the buttons of the head and of the toolbar: the drawer on a phone, else the sidebar. */
  toggleSidebar = (): void => {
    if (this.phone) this.setMenuOpen(!this.menuOpen)
    else this.bars.toggleSidebar()
  }

  toggleInspector = (): void => {
    this.bars.toggleInspector()
  }

  // ---- The separator of the sidebar (TP-13) ----

  grabSidebar = (): void => this.bars.grabSidebar()
  dragSidebar = (width: number): void => this.bars.dragSidebar(width)
  dropSidebar = (): void => this.bars.dropSidebar()
  stepSidebar = (delta: number): void => this.bars.stepSidebar(delta)
  restoreSidebar = (): void => this.bars.restoreSidebar()

  // ---- The separator of the inspector (TP-13) ----

  /**
   * The inspector of a page with no inspector button does not stow. When the user stowed the
   * inspector on board Main, a page with no button shows it, and its separator shows it again.
   */
  #shownInspector(): void {
    if (this.bars.state.inspector === BarState.Stowed) this.bars.toggleInspector()
  }

  grabInspector = (page: number, stowable: boolean): void => {
    this.#shownInspector()
    this.bars.grabInspector(page, stowable)
  }

  dragInspector = (width: number): void => this.bars.dragInspector(width)
  dropInspector = (): void => this.bars.dropInspector()

  stepInspector = (delta: number, page: number = INSPECTOR.start): void => {
    this.#shownInspector()
    this.bars.stepInspector(delta, page)
  }

  restoreInspector = (): void => {
    this.#shownInspector()
    this.bars.restoreInspector()
  }

  /**
   * ⌘B or Ctrl+B outside a text field hides or shows the sidebar. ⌘K or Ctrl+K opens the search,
   * but not while a page claims the keys for its palette (the issues page, Kiln Tracker FR-22).
   */
  keydown = (event: KeyboardEvent): void => {
    if (isHostKey(this.#app, event)) return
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
