import Component from '@glimmer/component'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { PanelLeft, PanelRight } from 'lucide'
import { Button, Icon, Toggle } from '@ember-joinery/ember'
import type ShellService from 'kiln/services/shell'

interface Signature {
  Args: {
    /** True when the page has an inspector: the toolbar then has the button that hides it. */
    inspector?: boolean
  }
  Blocks: {
    /** The title or the breadcrumb, at the start. */
    default: []
    /** The actions of the page, at the end, before the inspector button. */
    actions: []
  }
  Element: HTMLElement
}

/**
 * The slim toolbar at the top of the centre pane (board Main): the title or the breadcrumb at the
 * start, the actions and the inspector button at the end. When the sidebar is hidden, its first
 * button shows the sidebar again. On the desktop it is the drag region of the window.
 */
export default class ShellToolbar extends Component<Signature> {
  @service declare shell: ShellService

  get inspectorShown(): boolean {
    return !this.shell.inspectorHidden
  }

  <template>
    <div class='kiln-toolbar' data-test-kiln-toolbar ...attributes>
      {{#if this.shell.sidebarHidden}}
        <Button
          @variant='ghost'
          @size='icon'
          class='kiln-toolbar-icon'
          aria-label='Show the sidebar (⌘B)'
          {{on 'click' this.shell.toggleSidebar}}
        ><Icon @icon={{PanelLeft}} @size={{18}} /></Button>
      {{/if}}
      <div class='kiln-toolbar-title'>{{yield}}</div>
      {{#if (has-block 'actions')}}
        <div class='kiln-toolbar-actions'>{{yield to='actions'}}</div>
      {{/if}}
      {{#if @inspector}}
        <Toggle
          @pressed={{this.inspectorShown}}
          @onPressedChange={{this.shell.toggleInspector}}
          class='kiln-toolbar-icon'
          aria-label='Show or hide the inspector'
          data-test-kiln-inspector-toggle
        ><Icon @icon={{PanelRight}} @size={{18}} /></Toggle>
      {{/if}}
    </div>
  </template>
}
