import Component from '@glimmer/component'
import { service } from '@ember/service'
import { tracked } from '@glimmer/tracking'
import {
  cellSpanningFeature,
  createExpandedRowModel,
  rowExpandingFeature,
} from '@ember-lattice/core'
import { hash } from '@ember/helper'
import { modifier } from 'ember-modifier'
import { LatticeGrid, type GridState } from '@ember-lattice/ember'
import type { Group } from '@kiln/stacks'
import type RouterService from '@ember/routing/router-service'
import { Layout } from 'kiln/enums'
import { prModels } from './text.ts'
import type { SignalKind } from './signal.gts'
import { PrCell, SignalCell } from './tree-cells.gts'
import { childrenOf, groupOfRow, treeRows, type TreeRow } from './tree-rows.ts'

// The expanding feature and its row model make the grid a treegrid (ADR 0018 of Lattice). The
// grid of the template form adds them to its own features. The spanning feature lets the row of
// a group take the width of all columns (board Stacks).
const FEATURES = {
  rowExpandingFeature,
  cellSpanningFeature,
  expandedRowModel: createExpandedRowModel(),
}

const OPTIONS = {
  getSubRows: childrenOf,
  // A refresh gives new rows with the same IDs: a group that the user collapsed stays so.
  autoResetExpanded: false,
}

const rowId = (row: TreeRow) => row.id
/** The row of a group or a repo spans the five columns of the wide grid. */
const spanColumns = ({ row }: { row: { original: TreeRow } }) =>
  row.original.kind === 'pr' ? 1 : 5
const prValue = (row: TreeRow) => row.id
const word = (kind: SignalKind) => (row: TreeRow) =>
  row.kind === 'pr' ? row.member.signals[kind].word : ''

/** The expanded rows of the engine: true for all rows, or one entry for each row ID. */
type Expanded = true | Record<string, boolean>

/**
 * The Tree view (FR-6): the Lattice treegrid of repos, groups and pull requests, in the template
 * form of LatticeGrid 1.1 (rebuild FR-3). Each layout has its own grid, because the row height
 * of a grid does not change: a row of the phone layout has three lines, and a long title wraps.
 * The two grids share the expanded rows through `@state`, so a stack that the user collapsed
 * stays collapsed when the layout changes. A new `@data` array keeps the table of the grid.
 */
export default class Tree extends Component<{
  Args: {
    groups: Group[]
    label: string
    layout: Layout
    /** The ID of the selected row (board Stacks), or null. */
    selected?: string | null
    /** A click on a row, or Enter on a row of a group, selects the row and its group. */
    onSelect?: (row: string, group: Group) => void
  }
}> {
  @service declare router: RouterService

  /** The rows that the user opened or closed. All rows are open at first. */
  @tracked expanded: Expanded = true

  get phone(): boolean {
    return this.args.layout === Layout.Phone
  }

  get rows(): TreeRow[] {
    return treeRows(this.args.groups)
  }

  get state(): GridState {
    return { expanded: this.expanded }
  }

  onStateChange = (state: GridState): void => {
    const expanded = state['expanded'] as Expanded | undefined
    if (expanded !== undefined && expanded !== this.expanded) this.expanded = expanded
  }

  /**
   * Enter on a cell of a pull request opens it in the PR frame (FR-9). In the grid, the title and
   * the chips are not tab stops: the plan panel of the frame has the links (FR-7).
   */
  activate = ({ row }: { row: { original: unknown } }): void => {
    const tree = row.original as TreeRow
    if (tree.kind === 'pr') void this.router.transitionTo('pr', ...prModels(tree.member.pr))
    else this.select(tree)
  }

  select(row: TreeRow): void {
    this.args.onSelect?.(row.id, groupOfRow(row))
  }

  /** A click on a row selects it. Lattice gives each row its ID in `data-row-id`. */
  clicks = modifier((element: HTMLElement) => {
    const click = (event: MouseEvent) => {
      const id = (event.target as Element).closest('[data-row-id]')?.getAttribute('data-row-id')
      const row = id ? this.byId.get(id) : undefined
      if (row) this.select(row)
    }
    element.addEventListener('click', click)
    return () => element.removeEventListener('click', click)
  })

  get byId(): Map<string, TreeRow> {
    const all = new Map<string, TreeRow>()
    const add = (rows: TreeRow[]) => {
      for (const row of rows) {
        all.set(row.id, row)
        add(childrenOf(row) ?? [])
      }
    }
    add(this.rows)
    return all
  }

  <template>
    <div class='kiln-tree' data-test-kiln-tree {{this.clicks}}>
      {{#if this.phone}}
        {{! The phone layout (FR-24): one column that takes the width, with the signals of a pull
          request on a third line. Each row is measured. }}
        <LatticeGrid
          @data={{this.rows}}
          @getRowId={{rowId}}
          @features={{FEATURES}}
          @tableOptions={{OPTIONS}}
          @state={{this.state}}
          @onStateChange={{this.onStateChange}}
          @label={{@label}}
          @rowHeight='auto'
          @onCellActivate={{this.activate}}
          as |g|
        >
          <g.Column @id='pr' @label='Pull request' @size={{240}} @flex={{1}} @value={{prValue}}>
            <:cell as |c|><PrCell
                @row={{c.data}}
                @withSignals={{true}}
                @selected={{@selected}}
              /></:cell>
          </g.Column>
        </LatticeGrid>
      {{else}}
        <LatticeGrid
          @data={{this.rows}}
          @getRowId={{rowId}}
          @features={{FEATURES}}
          @tableOptions={{OPTIONS}}
          @state={{this.state}}
          @onStateChange={{this.onStateChange}}
          @label={{@label}}
          @rowHeight='auto'
          @onCellActivate={{this.activate}}
          as |g|
        >
          {{! The column sizes of board Stacks at 1440 px with the sidebar of 314 px (TP-13): the
            pull request takes the room that is left. With no `@minSize`, that room is 0 px in a
            narrow centre, for example at 1200 px, and the title goes away. From 180 px the grid
            scrolls sideways. }}
          <g.Column
            @id='pr'
            @label='Pull request'
            @size={{195}}
            @minSize={{180}}
            @flex={{1}}
            @value={{prValue}}
            @columnDef={{hash spanColumns=spanColumns}}
          >
            <:cell as |c|><PrCell @row={{c.data}} @selected={{@selected}} /></:cell>
          </g.Column>
          <g.Column @id='review' @label='Review' @size={{166}} @value={{word 'review'}}>
            <:cell as |c|><SignalCell @row={{c.data}} @kind='review' /></:cell>
          </g.Column>
          <g.Column @id='checks' @label='Checks' @size={{146}} @value={{word 'checks'}}>
            <:cell as |c|><SignalCell @row={{c.data}} @kind='checks' /></:cell>
          </g.Column>
          <g.Column @id='restack' @label='Restack' @size={{157}} @value={{word 'restack'}}>
            <:cell as |c|><SignalCell @row={{c.data}} @kind='restack' /></:cell>
          </g.Column>
          <g.Column @id='state' @label='State' @size={{96}} @value={{word 'state'}}>
            <:cell as |c|><SignalCell @row={{c.data}} @kind='state' /></:cell>
          </g.Column>
        </LatticeGrid>
      {{/if}}
    </div>
  </template>
}
