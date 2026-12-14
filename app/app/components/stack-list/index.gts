import ShellToolbar from 'kiln/components/shell/toolbar'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { on } from '@ember/modifier'
import { Alert, Button, Empty, Spinner } from '@ember-joinery/ember'
import type StackListService from 'kiln/services/stack-list'
import Cards from './cards.gts'
import Graph from './graph.gts'
import LinksDialog from './links-dialog.gts'
import { layoutFor, watchWidth } from './layout.ts'
import Tree from './tree.gts'
import ViewSwitch from './view-switch.gts'
import { View, type Layout } from 'kiln/enums'

interface StackListSignature {
  Args: { state: StackListService; view: View; onViewChange: (view: View) => void }
}

const is = (a: View, b: View) => a === b

const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const timeOf = (ms: number) => TIME.format(ms)

const COUNT = new Intl.NumberFormat('en')
/** The GitHub points that remain (NFR-6), for example "4,988 GitHub points left". */
const pointsText = (points: number) => `${COUNT.format(points)} GitHub points left`
const isCount = (points: number | null): points is number => points !== null

/** A read that failed: with no list, Kiln could not read it; with a list, it did not refresh. */
const errorText = (state: StackListService) =>
  state.list === null
    ? `Kiln could not read the list: ${state.error}`
    : `The list did not refresh: ${state.error}`

/**
 * The stack list (FR-5, FR-6): the view switch, the notice, and the groups in one view. Under
 * 600 CSS px it has the phone layout (FR-24): one column, and three lines for each pull request.
 */
export default class StackList extends Component<StackListSignature> {
  /** The width of the shell. The first guess is the window, until the observer reports. */
  @tracked width = window.innerWidth

  get reviews(): boolean {
    return this.args.state.kind === 'review-requests'
  }

  get inbox(): boolean {
    return this.args.state.kind === 'inbox'
  }

  get title(): string {
    return this.reviews ? 'Review requests' : this.inbox ? 'Inbox' : 'Stacks'
  }

  get layout(): Layout {
    return layoutFor(this.width)
  }

  setWidth = (width: number): void => {
    if (width !== this.width) this.width = width
  }

  <template>
    <div
      class='kiln-page'
      data-view={{@view.value}}
      data-layout={{this.layout.value}}
      data-test-kiln-stack-list
    >
      <ShellToolbar>
        <:default><h1 data-test-kiln-title>{{this.title}}</h1></:default>
        <:actions>
          <ViewSwitch @view={{@view}} @onChange={{@onViewChange}} />
          {{#if @state.updatedAt}}
            <span class='kiln-muted' data-test-kiln-list-updated>
              Updated at
              {{timeOf @state.updatedAt}}
            </span>
          {{/if}}
          {{#if (isCount @state.host.pointsLeft)}}
            <span class='kiln-muted' data-test-kiln-list-points>
              {{pointsText @state.host.pointsLeft}}
            </span>
          {{/if}}
          {{#if @state.host.pointsLow}}
            <span class='kiln-points-low' role='status' data-test-kiln-list-points-low>
              GitHub points are low: refresh by hand
            </span>
          {{/if}}
          <Button @variant='outline' @size='sm' {{on 'click' @state.refreshNow}}>Refresh</Button>
        </:actions>
      </ShellToolbar>
      <section
        class='kiln-list'
        data-view={{@view.value}}
        data-layout={{this.layout.value}}
        {{watchWidth this.setWidth}}
      >
        {{#if @state.error}}
          <Alert @variant='destructive' class='kiln-notice kiln-error' as |alert|>
            <alert.Description data-test-kiln-list-error>{{errorText @state}}</alert.Description>
          </Alert>
        {{/if}}
        {{#if @state.list}}
          {{#if @state.list.notice}}
            <Alert role='status' class='kiln-notice' as |alert|>
              <alert.Description
                data-test-kiln-list-notice
              >{{@state.list.notice}}</alert.Description>
            </Alert>
          {{/if}}
          {{#if @state.list.groups.length}}
            {{#if (is @view View.Cards)}}
              <Cards @groups={{@state.list.groups}} />
            {{else if (is @view View.Graph)}}
              <Graph @groups={{@state.list.groups}} />
            {{else}}
              <Tree
                @groups={{@state.list.groups}}
                @label={{if
                  this.reviews
                  'Review requests'
                  (if this.inbox 'Inbox' 'Created pull requests')
                }}
                @layout={{this.layout}}
              />
            {{/if}}
          {{else}}
            <Empty class='kiln-empty' data-test-kiln-list-empty as |e|>
              <e.Header>
                {{#if this.reviews}}
                  <e.Title>No pull request asks for your review</e.Title>
                  <e.Description>Kiln shows each open pull request that asks for your review on
                    GitHub.</e.Description>
                {{else if this.inbox}}
                  <e.Title>Nothing waits for you</e.Title>
                  <e.Description>Kiln shows each open pull request of others that names you: an
                    assignment, a mention or a comment.</e.Description>
                {{else}}
                  <e.Title>You have no open pull requests</e.Title>
                  <e.Description>Kiln shows each pull request that you open on GitHub.</e.Description>
                {{/if}}
              </e.Header>
            </Empty>
          {{/if}}
        {{else}}{{#unless @state.error}}
            <p class='kiln-loading'>
              <Spinner @label='Kiln reads the list' />
              <span aria-hidden='true'>Kiln reads the list.</span>
            </p>
          {{/unless}}{{/if}}
        <LinksDialog />
      </section>
    </div>
  </template>
}
