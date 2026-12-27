import Component from '@glimmer/component'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { modifier } from 'ember-modifier'
import { Menu, PanelLeft, PanelRight } from 'lucide'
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
 * button shows the sidebar again. On the desktop it is the drag region of the window. On a phone
 * (FR-24) the title row stays at the top with the button of the drawer, and the actions are under it.
 */
export default class ShellToolbar extends Component<Signature> {
  @service declare shell: ShellService

  /** The button that shows a stowed sidebar again. A phone has the button of the drawer. */
  get sidebarStowed(): boolean {
    return this.shell.sidebarHidden && !this.shell.phone
  }

  get inspectorShown(): boolean {
    return !this.shell.inspectorHidden
  }

  /** The text of `aria-expanded`. */
  get menuExpanded(): 'true' | 'false' {
    return this.shell.menuOpen ? 'true' : 'false'
  }

  /** The drawer gives the focus back to this button. */
  registerMenu = modifier((button: HTMLElement) => this.shell.registerMenu(button))

  <template>
    <div class='kiln-toolbar' data-test-kiln-toolbar ...attributes>
      {{#if this.sidebarStowed}}
        <Button
          @variant='ghost'
          @size='icon'
          class='kiln-toolbar-icon'
          aria-label='Show the sidebar (⌘B)'
          {{on 'click' this.shell.toggleSidebar}}
        ><Icon @icon={{PanelLeft}} @size={{18}} /></Button>
      {{/if}}
      <div class='kiln-toolbar-row'>
        <div class='kiln-toolbar-title'>{{yield}}</div>
        {{#if this.shell.phone}}
          <Button
            @variant='ghost'
            @size='icon'
            class='kiln-toolbar-icon kiln-menu'
            aria-label='Menu'
            aria-haspopup='dialog'
            aria-expanded={{this.menuExpanded}}
            data-test-kiln-menu
            {{this.registerMenu}}
            {{on 'click' this.shell.toggleSidebar}}
          ><Icon @icon={{Menu}} @size={{20}} /></Button>
        {{/if}}
      </div>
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
