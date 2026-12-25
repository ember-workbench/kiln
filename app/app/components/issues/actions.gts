import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { Button, DropdownMenu, Icon, ToggleGroup } from '@ember-joinery/ember'
import { CommandPalette, type PaletteMachine } from '@scribe-ts/palette'
import { Ellipsis } from 'lucide'
import { IssuesView } from 'kiln/enums'
import type IssuesPage from './index.gts'
import NewIssue from './new-issue.gts'

/** A page that the board of Issues has no button for. */
export interface IssuesLink {
  name: string
  route: string
  query?: Record<string, unknown>
}

const or = (a: unknown, b: unknown) => a || b

/** The surfaces of the issues. The table and the sheet show with the flag tracker.views. */
const ViewPicker: TOC<{
  Args: { view: IssuesView; views: boolean; onPick: (value: string | string[]) => void }
}> = <template>
  <ToggleGroup
    @type='single'
    @value={{@view.value}}
    @onValueChange={{@onPick}}
    @size='sm'
    aria-label='View'
    class='kiln-segmented'
    as |g|
  >
    <g.Item @value={{IssuesView.List.value}}>List</g.Item>
    <g.Item @value={{IssuesView.Board.value}}>Board</g.Item>
    {{#if @views}}
      <g.Item @value={{IssuesView.Table.value}}>Table</g.Item>
      <g.Item @value={{IssuesView.Sheet.value}}>Sheet</g.Item>
    {{/if}}
  </ToggleGroup>
</template>

/** The menu More: the palette, and the pages with no button of their own. */
const MoreMenu: TOC<{
  Args: {
    palette: boolean
    paletteKey: string
    openPalette: () => void
    pages: IssuesLink[]
    openPage: (page: IssuesLink) => void
    keepButton: IssuesPage['keepButton']
  }
}> = <template>
  <DropdownMenu @name='issues-more' as |m|>
    <Button
      @variant='ghost'
      @size='icon'
      class='kiln-toolbar-icon'
      aria-label='More'
      {{m.trigger}}
      {{@keepButton}}
    ><Icon @icon={{Ellipsis}} @size={{18}} /></Button>
    <m.Content data-test-kiln-issues-menu>
      {{#if @palette}}
        <m.Item @onSelect={{@openPalette}} data-test-kiln-palette-button>Search or run a command
          <m.Shortcut>{{@paletteKey}}</m.Shortcut></m.Item>
      {{/if}}
      {{#each @pages as |page|}}
        <m.Item @onSelect={{fn @openPage page}}>{{page.name}}</m.Item>
      {{/each}}
    </m.Content>
  </DropdownMenu>
</template>

/** The actions of the toolbar: the surface, the sync, New issue and More. */
export const TeamActions: TOC<{
  Args: {
    view: IssuesView
    views: boolean
    onPick: (value: string | string[]) => void
    tone: string
    sync: string
    palette: boolean
    paletteKey: string
    openPalette: () => void
    pages: IssuesLink[]
    openPage: (page: IssuesLink) => void
    keepButton: IssuesPage['keepButton']
  }
}> = <template>
  <ViewPicker @view={{@view}} @views={{@views}} @onPick={{@onPick}} />
  <span class='kiln-sync' data-tone={{@tone}} role='status' data-test-kiln-issues-sync><i
      aria-hidden='true'
    ></i>{{@sync}}</span>
  <NewIssue />
  {{#if (or @palette @pages.length)}}
    <MoreMenu
      @palette={{@palette}}
      @paletteKey={{@paletteKey}}
      @openPalette={{@openPalette}}
      @pages={{@pages}}
      @openPage={{@openPage}}
      @keepButton={{@keepButton}}
    />
  {{/if}}
</template>

/** The palette of the issues (Tracker WI-21), behind the flag tracker.palette. */
export const IssuesPalette: TOC<{ Args: { on: boolean; palette: PaletteMachine } }> = <template>
  {{#if @on}}
    <CommandPalette
      @palette={{@palette}}
      @label='Search or run a command'
      @placeholder='Search or run a command'
    />
  {{/if}}
</template>
