import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { Button, Spinner } from '@ember-joinery/ember'
import type StackListService from 'kiln/services/stack-list'
import type { View } from 'kiln/enums'
import ViewSwitch from './view-switch.gts'

const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

/**
 * The state of the list in the toolbar (board Loading B): while Kiln updates a list that shows,
 * "From 9:02 AM · Kiln updates the list"; after the update, "Updated just now"; else nothing.
 */
function stateText(state: StackListService): string {
  if (state.updating && state.updatedAt !== null)
    return `From ${TIME.format(state.updatedAt)} · Kiln updates the list`
  // The first rows show, and the full list is on its way.
  if (state.updating) return 'Kiln reads the checks'
  return state.justUpdated ? 'Updated just now' : ''
}

const ListState: TOC<{ Args: { text: string; updating: boolean } }> = <template>
  <span class='kiln-list-state' data-test-kiln-list-state>
    <span role='status' class='kiln-list-status'>
      {{#if @updating}}
        <Spinner class='kiln-list-spinner' aria-hidden='true' data-test-kiln-list-spinner />
      {{/if}}
      <span>{{@text}}</span>
    </span>
  </span>
</template>

/** The actions of the toolbar of the list: the view switch, the state of the list and Refresh. */
export const ListActions: TOC<{
  Args: {
    state: StackListService
    view: View
    switchable: boolean
    onViewChange: (view: View) => void
  }
}> = <template>
  {{#if @switchable}}
    <ViewSwitch @view={{@view}} @onChange={{@onViewChange}} />
  {{/if}}
  {{#if @state.host.pointsLow}}
    <span class='kiln-points-low' role='status' data-test-kiln-list-points-low>
      GitHub points are low: refresh by hand
    </span>
  {{/if}}
  {{#let (stateText @state) as |text|}}
    {{#if text}}
      <ListState @text={{text}} @updating={{@state.updating}} />
    {{/if}}
  {{/let}}
  <Button
    @variant='outline'
    disabled={{@state.firstRead}}
    {{on 'click' @state.refreshNow}}
  >Refresh</Button>
</template>
