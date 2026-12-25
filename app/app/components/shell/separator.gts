import Component from '@glimmer/component'
import { on } from '@ember/modifier'
import { modifier } from 'ember-modifier'

interface Signature {
  Args: {
    /** The name of the separator, for example "Resize the sidebar". */
    label: string
    /** `sidebar` (at the end of the sidebar) or `inspector` (at the start of the inspector). */
    bar: 'sidebar' | 'inspector'
    /** The width of the bar in CSS px, and its limits. */
    value: number
    min: number
    max: number
    /** True while a pointer drags the separator: the `Resizing` state of the statechart. */
    resizing: boolean
    onGrab: () => void
    onDrag: (width: number) => void
    onDrop: () => void
    onStep: (delta: number) => void
    onRestore: () => void
    /** Enter stows the bar. A bar with no `onStow` does not stow. */
    onStow?: () => void
  }
  Element: HTMLDivElement
}

/** The px of one arrow key, as STEP of `ShellBars`. */
const STEP = 16
/** Home and End go to the limits: the statechart keeps the width in them. */
const FAR = 10_000

/**
 * The window splitter of a side bar (TP-13, owner decision 19), in the pattern of the WAI-ARIA
 * window splitter: a drag, the arrow keys, Home, End, Enter (stow) and a double click (the width
 * of the start). Written by hand: Joinery's AppShell has no resize, and its Resizable and
 * SplitView lay out a flex group in percent with hidden overflow, which breaks the grid of the
 * AppShell and the scroll of the page. The statechart `ShellBars` holds each width and state.
 */
export default class ShellSeparator extends Component<Signature> {
  /** +1 when a move to the end makes the bar wider (the sidebar), -1 for the inspector. */
  get direction(): number {
    return this.args.bar === 'sidebar' ? 1 : -1
  }

  /** The pointer of a drag, on the document, so a drag outside the separator still counts. */
  drag = modifier((element: HTMLElement) => {
    let startX = 0
    let startWidth = 0
    let scale = 1
    const doc = element.ownerDocument
    const move = (event: PointerEvent) => {
      if (!this.args.resizing) return
      this.args.onDrag(startWidth + (this.direction * (event.clientX - startX)) / scale)
    }
    const up = () => {
      doc.removeEventListener('pointermove', move)
      doc.removeEventListener('pointerup', up)
      doc.removeEventListener('pointercancel', up)
      if (this.args.resizing) this.args.onDrop()
    }
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return
      event.preventDefault()
      // The test page scales its container: a client px is `scale` CSS px.
      scale = element.getBoundingClientRect().width / element.offsetWidth || 1
      startX = event.clientX
      startWidth = this.args.value
      this.args.onGrab()
      doc.addEventListener('pointermove', move)
      doc.addEventListener('pointerup', up)
      doc.addEventListener('pointercancel', up)
    }
    element.addEventListener('pointerdown', down)
    return () => {
      element.removeEventListener('pointerdown', down)
      doc.removeEventListener('pointermove', move)
      doc.removeEventListener('pointerup', up)
      doc.removeEventListener('pointercancel', up)
    }
  })

  keydown = (event: KeyboardEvent): void => {
    const steps: Record<string, number> = {
      ArrowRight: this.direction * STEP,
      ArrowLeft: -this.direction * STEP,
      Home: -FAR,
      End: FAR,
    }
    if (event.key in steps) {
      event.preventDefault()
      this.args.onStep(steps[event.key]!)
    } else if (event.key === 'Enter' && this.args.onStow) {
      event.preventDefault()
      this.args.onStow()
    }
  }

  <template>
    {{! A window splitter is a focusable separator with a value (WAI-ARIA 1.2). }}
    {{! template-lint-disable no-invalid-interactive }}
    <div
      role='separator'
      class='kiln-bar-separator'
      data-bar={{@bar}}
      data-resizing={{if @resizing 'true'}}
      aria-label={{@label}}
      aria-orientation='vertical'
      aria-valuenow={{@value}}
      aria-valuemin={{@min}}
      aria-valuemax={{@max}}
      tabindex='0'
      data-test-kiln-separator={{@bar}}
      {{this.drag}}
      {{on 'keydown' this.keydown}}
      {{on 'dblclick' @onRestore}}
      ...attributes
    ></div>
  </template>
}
