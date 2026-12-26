import Component from '@glimmer/component'
import { service } from '@ember/service'
import { htmlSafe } from '@ember/template'
import type { TOC } from '@ember/component/template-only'
import { BarState, INSPECTOR } from '@kiln/host'
import ShellSeparator from 'kiln/components/shell/separator'
import type ShellService from 'kiln/services/shell'

interface Signature {
  Args: {
    /** The name of the pane, for example "Inspector" or "Selected flag". */
    label: string
    /** The width of the pane in CSS px: 320 by default, 340 or 360 on the tracker boards. */
    width?: number
    /**
     * True when the inspector button of the toolbar hides this pane. Only board Main (the PR
     * page) has the button, so on another page a hidden inspector shows again.
     */
    hideable?: boolean
  }
  Blocks: { default: [] }
  Element: HTMLElement
}

const Pane: TOC<{
  Args: { label: string; style: ReturnType<typeof htmlSafe> }
  Blocks: { default: []; separator: [] }
  Element: HTMLElement
}> = <template>
  <aside
    class='kiln-inspector'
    aria-label={{@label}}
    style={{@style}}
    data-test-kiln-inspector
    ...attributes
  >{{yield to='separator'}}{{yield}}</aside>
</template>

/**
 * The inspector of a page (board Main): an `<aside>` beside the centre pane. The page renders it,
 * so it keeps the state of the page, and the shell shows it in its last pane. The button of the
 * toolbar hides a `@hideable` pane. With no frame (a story), it stays where the page renders it.
 */
export default class ShellInspector extends Component<Signature> {
  @service declare shell: ShellService

  get hidden(): boolean {
    return this.args.hideable === true && this.shell.inspectorHidden
  }

  /** The width that the page gives the inspector. */
  get pageWidth(): number {
    return this.args.width ?? INSPECTOR.start
  }

  /** The width that the user gave it with the separator (TP-13), else the width of the page. */
  get width(): number {
    return this.shell.inspectorWidth ?? this.pageWidth
  }

  get style() {
    return htmlSafe(`--kiln-inspector-width: ${this.width}px`)
  }

  get resizing(): boolean {
    return this.shell.inspectorState === BarState.Resizing
  }

  /** Only an inspector that the toolbar button shows again can stow (board Main). */
  get stowable(): boolean {
    return this.args.hideable === true
  }

  grab = (): void => this.shell.grabInspector(this.pageWidth, this.stowable)
  step = (delta: number): void => this.shell.stepInspector(delta, this.pageWidth)

  <template>
    {{#unless this.hidden}}
      {{#if this.shell.framed}}
        {{#in-element this.shell.inspectorSlot insertBefore=null}}
          <Pane @label={{@label}} @style={{this.style}} ...attributes>
            <:separator>
              <ShellSeparator
                @label='Resize the inspector'
                @bar='inspector'
                @value={{this.width}}
                @min={{INSPECTOR.min}}
                @max={{INSPECTOR.max}}
                @resizing={{this.resizing}}
                @onGrab={{this.grab}}
                @onDrag={{this.shell.dragInspector}}
                @onDrop={{this.shell.dropInspector}}
                @onStep={{this.step}}
                @onRestore={{this.shell.restoreInspector}}
                @onStow={{if this.stowable this.shell.toggleInspector}}
              />
            </:separator>
            <:default>{{yield}}</:default>
          </Pane>
        {{/in-element}}
      {{else}}
        <Pane @label={{@label}} @style={{this.style}} ...attributes>{{yield}}</Pane>
      {{/if}}
    {{/unless}}
  </template>
}
