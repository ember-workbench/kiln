import ShellToolbar from 'kiln/components/shell/toolbar'
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { Alert } from '@ember-joinery/ember'
import { GroupKind, type Group } from '@kiln/stacks'
import ShellInspector from 'kiln/components/shell/inspector'
import StackInspector from './inspector.gts'
import InspectorSkeleton from 'kiln/components/shell/inspector-skeleton'
import ListSkeleton from './skeleton.gts'
import type StackListService from 'kiln/services/stack-list'
import { ListActions } from './list-actions.gts'
import { ListEmpty, ListGroups } from './list-groups.gts'
import LinksDialog from './links-dialog.gts'
import { mergeableOf } from './merge-action.gts'
import { layoutFor, watchWidth } from './layout.ts'
import { groupOfRow, treeRows } from './tree-rows.ts'
import { View, type Layout } from 'kiln/enums'

interface StackListSignature {
  Args: { state: StackListService; view: View; onViewChange: (view: View) => void }
}

/** A read that failed: with no list, Kiln could not read it; with a list, it did not refresh. */
const errorText = (state: StackListService) =>
  state.list === null
    ? `Kiln could not read the list: ${state.error}`
    : `The list did not refresh: ${state.error}`

/** A row of the list, and the group that the inspector shows for it. */
interface Selected {
  row: string
  group: Group
}

/**
 * The row of the start: the pull request that the panel says to merge, so the row and the Merge
 * button agree. A group with nothing to merge has its own row.
 */
function firstRow(groups: Group[]): Selected | null {
  const [group] = groups
  if (!group) return null
  if (group.kind === GroupKind.Single) return { row: `repo:${group.repo}`, group }
  const next = mergeableOf(group)
  return { row: next ? `pr:${next.pr.id}` : `group:${group.key}`, group }
}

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

  /** The name of the Tree for a screen reader. */
  get treeLabel(): string {
    return this.reviews ? 'Review requests' : this.inbox ? 'Inbox' : 'Created pull requests'
  }

  /** "11 pull requests", or an empty text before the first list. */
  get count(): string {
    const groups = this.args.state.list?.groups ?? []
    const count = groups.reduce((sum, group) => sum + group.members.length, 0)
    return count ? `${count} pull ${count === 1 ? 'request' : 'requests'}` : ''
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
  @tracked picked: Selected | null = null

  /**
   * The selected row and the group of the inspector: the one that the user picked while the list
   * has it, else the row of the current pull request (board Stacks), else the first group.
   */
  get selected(): Selected | null {
    const groups = this.args.state.list?.groups ?? []
    return this.pickedRow(groups) ?? this.currentRow(groups) ?? firstRow(groups)
  }

  pickedRow(groups: Group[]): Selected | null {
    if (!this.picked) return null
    const { row, group: picked } = this.picked
    const group = groupOfKey(groups, picked.key)
    return group ? { row, group } : null
  }

  currentRow(groups: Group[]): Selected | null {
    const current = this.args.state.openedPr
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
        <:default>
          <h1 data-test-kiln-title>{{this.title}}</h1>
          {{#if this.count}}
            <span class='kiln-list-count' data-test-kiln-list-count>{{this.count}}</span>
          {{/if}}
        </:default>
        <:actions>
          <ListActions
            @state={{@state}}
            @view={{@view}}
            @switchable={{this.switchable}}
            @onViewChange={{@onViewChange}}
          />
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
            <ListGroups
              @groups={{@state.list.groups}}
              @view={{this.view}}
              @label={{this.treeLabel}}
              @layout={{this.layout}}
              @selected={{this.selected.row}}
              @onSelect={{this.select}}
            />
          {{else}}
            <ListEmpty @kind={{@state.kind}} />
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
