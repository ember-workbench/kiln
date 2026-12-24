import ShellToolbar from 'kiln/components/shell/toolbar'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { on } from '@ember/modifier'
import { Alert, Button, Empty, Spinner } from '@ember-joinery/ember'
import { GroupKind, type Group } from '@kiln/stacks'
import ShellInspector from 'kiln/components/shell/inspector'
import StackInspector from './inspector.gts'
import InspectorSkeleton from 'kiln/components/shell/inspector-skeleton'
import ListSkeleton from './skeleton.gts'
import type StackListService from 'kiln/services/stack-list'
import Cards from './cards.gts'
import Graph from './graph.gts'
import LinksDialog from './links-dialog.gts'
import { layoutFor, watchWidth } from './layout.ts'
import Tree from './tree.gts'
import { groupOfRow, treeRows } from './tree-rows.ts'
import ViewSwitch from './view-switch.gts'
import { View, type Layout } from 'kiln/enums'

interface StackListSignature {
  Args: { state: StackListService; view: View; onViewChange: (view: View) => void }
}

const is = (a: View, b: View) => a === b

const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

/**
 * The state of the list in the toolbar (board Loading B): while Kiln updates a list that shows,
 * "From 9:02 AM · Kiln updates the list"; after the update, "Updated just now"; else nothing.
 */
function stateText(state: StackListService): string {
  if (state.updating && state.updatedAt !== null)
    return `From ${TIME.format(state.updatedAt)} · Kiln updates the list`
  return state.justUpdated ? 'Updated just now' : ''
}

/** A read that failed: with no list, Kiln could not read it; with a list, it did not refresh. */
const errorText = (state: StackListService) =>
  state.list === null
    ? `Kiln could not read the list: ${state.error}`
    : `The list did not refresh: ${state.error}`

/** The group with a key: a group of the list, or the group of a repo row of the Tree. */
const groupOfKey = (groups: Group[], key: string): Group | undefined =>
  groups.find(group => group.key === key) ??
  treeRows(groups)
    .map(groupOfRow)
    .find(group => group.key === key)

/**
 * The stack list (FR-5, FR-6) in the three panes (board Stacks): the toolbar with the title, the
 * view switch and Refresh; the notice and the groups in one view; and the inspector with the
 * summary of the selected stack. The sidebar foot has the time of the list and the points. Inbox
 * and Review requests have the same layout, in the Tree, with no view switch (DEC-4). Under 600
 * CSS px it has the phone layout (FR-24): one column, and three lines for each pull request.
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

  /** Only Stacks has the three views. Inbox and Review requests show the Tree (DEC-4). */
  get view(): View {
    return this.reviews || this.inbox ? View.Tree : this.args.view
  }

  get switchable(): boolean {
    return !this.reviews && !this.inbox
  }

  /** The row that the user selected (board Stacks), and its group. */
  @tracked picked: { row: string; group: Group } | null = null

  /**
   * The selected row and the group of the inspector: the one that the user picked while the list
   * has it, else the row of the current pull request (board Stacks), else the first group.
   */
  get selected(): { row: string; group: Group } | null {
    const groups = this.args.state.list?.groups ?? []
    const picked = this.picked
    const group = picked ? groupOfKey(groups, picked.group.key) : undefined
    if (picked && group) return { row: picked.row, group }
    const current = this.currentRow(groups)
    if (current) return current
    const first = groups[0]
    if (!first) return null
    return {
      row: first.kind === GroupKind.Single ? `repo:${first.repo}` : `group:${first.key}`,
      group: first,
    }
  }

  currentRow(groups: Group[]): { row: string; group: Group } | null {
    const current = this.args.state.currentPr
    for (const group of groups)
      for (const member of group.members)
        if (`${member.pr.repo}#${member.pr.number}` === current)
          return { row: `pr:${member.pr.id}`, group }
    return null
  }

  select = (row: string, group: Group): void => {
    this.picked = { row, group }
  }

  setWidth = (width: number): void => {
    if (width !== this.width) this.width = width
  }

  <template>
    <div
      class='kiln-page'
      data-view={{this.view.value}}
      data-layout={{this.layout.value}}
      data-test-kiln-stack-list
    >
      <ShellToolbar>
        <:default><h1 data-test-kiln-title>{{this.title}}</h1></:default>
        <:actions>
          {{#if this.switchable}}
            <ViewSwitch @view={{@view}} @onChange={{@onViewChange}} />
          {{/if}}
          {{#if @state.host.pointsLow}}
            <span class='kiln-points-low' role='status' data-test-kiln-list-points-low>
              GitHub points are low: refresh by hand
            </span>
          {{/if}}
          {{#let (stateText @state) as |text|}}
            {{#if text}}
              <span class='kiln-list-state' data-test-kiln-list-state>
                <span role='status' class='kiln-list-status'>
                  {{#if @state.updating}}
                    <Spinner
                      class='kiln-list-spinner'
                      aria-hidden='true'
                      data-test-kiln-list-spinner
                    />
                  {{/if}}
                  <span>{{text}}</span>
                </span>
              </span>
            {{/if}}
          {{/let}}
          <Button
            @variant='outline'
            disabled={{@state.firstRead}}
            {{on 'click' @state.refreshNow}}
          >Refresh</Button>
        </:actions>
      </ShellToolbar>
      {{#if @state.updating}}
        {{! The bar of 2 px of board Loading B. Joinery Progress shows a value, and this bar runs
          with no value, so it is markup. }}
        <div class='kiln-list-track' aria-hidden='true'>
          <div class='kiln-list-run' data-test-kiln-list-progress></div>
        </div>
      {{/if}}
      <section
        class='kiln-list'
        data-view={{this.view.value}}
        data-layout={{this.layout.value}}
        aria-busy={{if @state.firstRead 'true' 'false'}}
        data-test-kiln-list-section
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
            {{#if (is this.view View.Cards)}}
              <Cards @groups={{@state.list.groups}} />
            {{else if (is this.view View.Graph)}}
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
                @selected={{this.selected.row}}
                @onSelect={{this.select}}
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
        {{else if @state.firstRead}}
          <ListSkeleton />
        {{/if}}
        <LinksDialog />
      </section>
      {{#if this.selected}}
        <ShellInspector @label='Inspector' data-test-kiln-stack-inspector>
          <StackInspector @group={{this.selected.group}} />
        </ShellInspector>
      {{else if @state.firstRead}}
        <ShellInspector @label='Inspector' aria-busy='true'>
          <InspectorSkeleton />
        </ShellInspector>
      {{/if}}
    </div>
  </template>
}
