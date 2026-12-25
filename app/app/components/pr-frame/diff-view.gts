import Component from '@glimmer/component'
import { htmlSafe, type SafeString } from '@ember/template'
import { modifier } from 'ember-modifier'
import { VirtualScroll } from '@ember-lattice/virtual'
import { RowViewCache, type DiffRow, type RowView } from '@kiln/pr'
import DiffRowView from './diff-rows.gts'
import type { DiffScroll } from './diff-scroll.ts'

type View = RowView<SafeString>

const place = (start: number) => htmlSafe(`transform: translateY(${start}px)`)
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '])

interface DiffViewSignature {
  Args: {
    scroll: DiffScroll
    rows: DiffRow[]
    /** The path of each file, by its index. */
    paths: string[]
    label: string
    /** The row of the thread or the annotation that n and p went to. */
    mark: number | null
    /** The row of the place after a load or a fold (FR-25). */
    focus: number | null
    /** The number of loads and folds that gave the focus to the row of the place. */
    focusCount: number
    /** True once after each load or fold: the row of the place then takes the focus. */
    claimFocus: () => boolean
    opens: (url: string | null) => boolean
  }
}

/**
 * The diff of Files changed (FR-12): the virtual scroll of Lattice draws only the rows on the
 * screen. Each row is an item of one list: the name of a file, a hunk, a line or a pair of lines,
 * a thread or an annotation. The signs + and - say what the colours say.
 */
export default class DiffView extends Component<DiffViewSignature> {
  readonly #views = new RowViewCache(place)

  /** The rows on the screen. A row that keeps its place keeps its view (`rowViews`, NFR-5). */
  get views(): View[] {
    return this.#views.views(this.args.rows, this.args.scroll.state.virtualItems)
  }

  get sizerStyle(): SafeString {
    return htmlSafe(`block-size: ${this.args.scroll.state.totalSize}px`)
  }

  pathOf = (row: DiffRow): string => this.args.paths[row.file] ?? ''
  isMark = (index: number): boolean => this.args.mark === index
  isFocus = (index: number): boolean => this.args.focus === index
  takesFocus = (index: number): boolean => this.args.mark === index || this.args.focus === index

  /** Give the virtualizer the rows after the render, never during it. */
  sync = modifier((_element: HTMLElement, [rows]: [DiffRow[]]) => {
    this.args.scroll.setRows(rows)
  })

  /** A wheel, a touch, a pointer or a scroll key on the diff starts a scroll of the user. */
  intent = modifier((element: HTMLElement) => {
    const { userIntent } = this.args.scroll
    const onKey = (event: KeyboardEvent) => {
      if (SCROLL_KEYS.has(event.key)) userIntent()
    }
    const events = ['wheel', 'touchstart', 'pointerdown'] as const
    for (const name of events) element.addEventListener(name, userIntent, { passive: true })
    element.addEventListener('keydown', onKey)
    return () => {
      for (const name of events) element.removeEventListener(name, userIntent)
      element.removeEventListener('keydown', onKey)
    }
  })

  /** Measure a row (ResizeObserver, through the virtualizer), as LatticeList does. */
  measure = modifier((element: HTMLElement, [id]: [string, number]) => {
    const virtualizer = this.args.scroll.state.virtualizer
    const run = () => {
      if (!element.isConnected) return
      if (virtualizer.options.getItemKey(Number(element.dataset['index'])) === id)
        virtualizer.measureElement(element)
    }
    if (virtualizer.options.getItemKey(Number(element.dataset['index'])) === id) run()
    else queueMicrotask(run)
    return () => virtualizer.measureElement(null)
  })

  /**
   * The thread or the annotation that n and p went to gets the focus, so a reader reads it. The
   * row of the place gets it after each load or fold (`@focusCount` counts them). The virtual
   * scroll can draw that row again; the new row takes the focus back only when no other element
   * out of the diff has it.
   */
  focus = modifier((element: HTMLElement, [mark, place]: [boolean, boolean, number]) => {
    if (!mark && !place) return
    if (mark || this.args.claimFocus() || this.#focusIsFree(element))
      element.focus({ preventScroll: true })
  })

  #focusIsFree(element: HTMLElement): boolean {
    const active = document.activeElement
    if (active === null || active === document.body) return true
    return element.closest('.kiln-diff')?.contains(active) ?? false
  }

  <template>
    <div
      class='kiln-diff'
      role='region'
      aria-label='Diff'
      tabindex='0'
      data-rows={{@rows.length}}
      data-test-kiln-diff
      {{VirtualScroll @scroll.state}}
      {{this.sync @rows}}
      {{this.intent}}
    >
      <div class='kiln-diff-sizer' role='list' aria-label={{@label}} style={{this.sizerStyle}}>
        {{#each this.views key='id' as |view|}}
          <div
            class='kiln-diff-row'
            role='listitem'
            data-kind={{view.row.kind}}
            data-path={{this.pathOf view.row}}
            data-index={{view.index}}
            data-current={{if (this.isMark view.index) 'true'}}
            tabindex={{if (this.takesFocus view.index) '-1'}}
            style={{view.style}}
            data-test-kiln-diff-row
            {{this.measure view.id view.index}}
            {{this.focus (this.isMark view.index) (this.isFocus view.index) @focusCount}}
          >
            <DiffRowView @row={{view.row}} @opens={{@opens}} />
          </div>
        {{/each}}
      </div>
    </div>
  </template>
}
