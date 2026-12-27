// The side bars of the three panes (three-pane plan TP-13, owner decision 19): the sidebar and the
// inspector. The user resizes each bar with a drag or the keys of a window splitter, and stows it.
// One statechart with a region for each bar, so the app keeps no status boolean. It is in a
// package, because the app compiles legacy decorators and Switchyard needs the TC39 decorators.
import { Machine, region, State, transition } from '@switchyard-ts/core'

/** The state of one bar. */
export class BarState extends State {
  declare private readonly brand: never
  static Shown = BarState.of('shown')
  /** A pointer drags the separator of the bar. */
  static Resizing = BarState.of('resizing')
  /** The bar is out of the way. ⌘B, or the button of the toolbar, shows it again. */
  static Stowed = BarState.of('stowed')
}

/** The limits of a bar in CSS px, and its width at the start. */
export interface BarLimits {
  min: number
  start: number
  max: number
}

/** The sidebar: 280 px, from the approved board of the app polish (314 px before). */
export const SIDEBAR: BarLimits = Object.freeze({ min: 240, start: 280, max: 480 })

/** The inspector: a page gives its own width (320, 340 or 360 px). */
export const INSPECTOR: BarLimits = Object.freeze({ min: 280, start: 320, max: 560 })

/** The px of one arrow key on a separator. */
export const STEP = 16

/** A drag that ends this many px under the minimum stows the bar. */
export const STOW_PAST = 100

const clamp = (width: number, { min, max }: BarLimits) =>
  Math.round(Math.min(max, Math.max(min, width)))

export class ShellBars extends Machine<{ sidebar: BarState; inspector: BarState }> {
  /** The state of each bar: a parallel region (see the calls of `region` after the class). */
  declare readonly sidebar: BarState
  declare readonly inspector: BarState

  /** The width of the sidebar in CSS px. */
  sidebarWidth = SIDEBAR.start
  /** The width that the user gave the inspector, or null for the width of the page. */
  inspectorWidth: number | null = null

  /** The width of a bar before its drag, and the width that the pointer asks for now. */
  #sidebarBefore = SIDEBAR.start
  #sidebarAsked = SIDEBAR.start
  #inspectorBefore: number | null = null
  #inspectorAsked = INSPECTOR.start
  /** False on a page with no inspector button: there a drag does not stow the inspector. */
  #inspectorStowable = true

  /** True when the drag of the sidebar asks for a width far under its minimum. */
  get sidebarPastMin(): boolean {
    return this.#sidebarAsked <= SIDEBAR.min - STOW_PAST
  }

  get inspectorPastMin(): boolean {
    return this.#inspectorStowable && this.#inspectorAsked <= INSPECTOR.min - STOW_PAST
  }

  // ---- The sidebar ----

  /** ⌘B, the button of the sidebar head, or Enter on its separator: stows the sidebar. */
  @transition({ from: BarState.Shown, to: BarState.Stowed, in: 'sidebar' })
  toggleSidebar(): void {}

  /** ⌘B, or the button of the toolbar: shows the stowed sidebar at its width. */
  @transition({ from: BarState.Stowed, to: BarState.Shown, in: 'sidebar', event: 'toggleSidebar' })
  showSidebar(): void {}

  /** A pointer takes the separator of the sidebar. */
  @transition({ from: BarState.Shown, to: BarState.Resizing, in: 'sidebar' })
  grabSidebar(): void {
    this.#sidebarBefore = this.sidebarWidth
    this.#sidebarAsked = this.sidebarWidth
  }

  /** The pointer moves: the sidebar takes the width, in its limits. */
  @transition({ from: BarState.Resizing, in: 'sidebar' })
  dragSidebar(width: number): void {
    this.#sidebarAsked = width
    this.sidebarWidth = clamp(width, SIDEBAR)
  }

  /** The pointer lets go. */
  @transition({
    from: BarState.Resizing,
    to: BarState.Shown,
    in: 'sidebar',
    guard: (m: ShellBars) => !m.sidebarPastMin,
  })
  dropSidebar(): void {}

  /** The pointer lets go far under the minimum: the sidebar stows at its width before the drag. */
  @transition({
    from: BarState.Resizing,
    to: BarState.Stowed,
    in: 'sidebar',
    guard: (m: ShellBars) => m.sidebarPastMin,
    event: 'dropSidebar',
  })
  stowSidebarByDrag(): void {
    this.sidebarWidth = this.#sidebarBefore
  }

  /** An arrow key (± STEP), Home or End on the separator of the sidebar. */
  @transition({ from: BarState.Shown, in: 'sidebar' })
  stepSidebar(delta: number): void {
    this.sidebarWidth = clamp(this.sidebarWidth + delta, SIDEBAR)
  }

  /** A double click on the separator: the width of the start. */
  @transition({ from: BarState.Shown, in: 'sidebar' })
  restoreSidebar(): void {
    this.sidebarWidth = SIDEBAR.start
  }

  // ---- The inspector ----

  /** The button of the toolbar, or Enter on its separator: stows the inspector. */
  @transition({ from: BarState.Shown, to: BarState.Stowed, in: 'inspector' })
  toggleInspector(): void {}

  @transition({
    from: BarState.Stowed,
    to: BarState.Shown,
    in: 'inspector',
    event: 'toggleInspector',
  })
  showInspector(): void {}

  /**
   * A pointer takes the separator of the inspector. `page` is the width that the page gives, and
   * `stowable` is false on a page with no inspector button in its toolbar.
   */
  @transition({ from: BarState.Shown, to: BarState.Resizing, in: 'inspector' })
  grabInspector(page: number, stowable = true): void {
    this.#inspectorStowable = stowable
    this.#inspectorBefore = this.inspectorWidth
    this.#inspectorAsked = this.inspectorWidth ?? page
  }

  /** The pointer moves to the start of the window: the inspector gets wider. */
  @transition({ from: BarState.Resizing, in: 'inspector' })
  dragInspector(width: number): void {
    this.#inspectorAsked = width
    this.inspectorWidth = clamp(width, INSPECTOR)
  }

  @transition({
    from: BarState.Resizing,
    to: BarState.Shown,
    in: 'inspector',
    guard: (m: ShellBars) => !m.inspectorPastMin,
  })
  dropInspector(): void {}

  @transition({
    from: BarState.Resizing,
    to: BarState.Stowed,
    in: 'inspector',
    guard: (m: ShellBars) => m.inspectorPastMin,
    event: 'dropInspector',
  })
  stowInspectorByDrag(): void {
    this.inspectorWidth = this.#inspectorBefore
  }

  /** An arrow key, Home or End on the separator of the inspector. */
  @transition({ from: BarState.Shown, in: 'inspector' })
  stepInspector(delta: number, page: number = INSPECTOR.start): void {
    this.inspectorWidth = clamp((this.inspectorWidth ?? page) + delta, INSPECTOR)
  }

  /** A double click on the separator: the width of the page again. */
  @transition({ from: BarState.Shown, in: 'inspector' })
  restoreInspector(): void {
    this.inspectorWidth = null
  }
}

// The two regions. The app compiles this file with the legacy decorators, which have no
// `accessor`, and the tests with the TC39 decorators. A call of `region` on the prototype is the
// legacy form, and Switchyard reads it in both cases.
region(BarState)(ShellBars.prototype, 'sidebar')
region(BarState)(ShellBars.prototype, 'inspector')
