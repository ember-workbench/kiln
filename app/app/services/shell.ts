import Service from '@ember/service'
import { tracked } from '@glimmer/tracking'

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

  toggleSidebar = (): void => {
    this.sidebarHidden = !this.sidebarHidden
  }

  toggleInspector = (): void => {
    this.inspectorHidden = !this.inspectorHidden
  }

  /** ⌘B or Ctrl+B, outside a text field. */
  keydown = (event: KeyboardEvent): void => {
    if (event.key.toLowerCase() !== 'b' || !(event.metaKey || event.ctrlKey)) return
    if (event.altKey || event.shiftKey || typing(event.target)) return
    event.preventDefault()
    this.toggleSidebar()
  }
}

declare module '@ember/service' {
  interface Registry {
    shell: ShellService
  }
}
