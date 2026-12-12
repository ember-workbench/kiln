import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { Alert, Label, NativeSelect } from '@ember-joinery/ember'
import { createExpandedRowModel, rowExpandingFeature } from '@ember-lattice/core'
import { LatticeGrid, type GridState } from '@ember-lattice/ember'
import {
  groupKeys,
  IssueColumn,
  IssueDimension,
  issueTree,
  NONE,
  Priority,
  type BulkEdit,
  type IssueRow,
  type IssueTreeRow,
  type WorkflowState,
} from '@kiln/tracker-docs'
import { StateCategory } from '@kiln/tracker'
import type TrackerService from 'kiln/services/tracker'
import { bulkWords, keyLabel, points, PRIORITY } from './text.ts'

interface Signature {
  Args: {
    rows: readonly IssueRow[]
    columns: readonly IssueColumn[]
    workflow: readonly WorkflowState[]
    team: string
    /** The sheet: rows with a check box, and the bulk edit of the selected rows. */
    sheet: boolean
  }
}

// The expanding feature and its row model make the table a treegrid of sub-issues (ADR 0018 of
// Lattice), as the Tree of the stack list.
const FEATURES = { rowExpandingFeature, expandedRowModel: createExpandedRowModel() }
const TREE_OPTIONS = {
  getSubRows: (row: IssueTreeRow) => row.children,
  // An edit gives new rows with the same IDs: a parent that the person closed stays closed.
  autoResetExpanded: false,
}
const SHEET_OPTIONS = { autoResetRowSelection: false }

const rowId = (row: IssueRow) => row.id
const issueText = (row: IssueRow) => `${row.display} ${row.title}`
const priorityText = (row: IssueRow) => PRIORITY.get(row.priority)?.name ?? 'No priority'
const estimateText = (row: IssueRow) => {
  const { median, range } = points(row.estimate)
  return range ? `${median} ${range}` : median
}
const assigneeText = (row: IssueRow) => row.assignee ?? 'No assignee'
const projectText = (row: IssueRow) => row.project ?? 'No project'
const cycleText = (row: IssueRow) => row.cycle ?? 'No cycle'
const stateText = (row: IssueRow) => row.stateName

type Expanded = true | Record<string, boolean>

/** A person does not move an issue to In release or Live: GitHub and Benchdog do. */
const RELEASE: readonly StateCategory[] = [StateCategory.InRelease, StateCategory.Live]

/**
 * The table and the sheet of the issues (Kiln Tracker WI-20, FR-21). The table is a Lattice
 * treegrid: each sub-issue is a row under its parent. The sheet is a flat Lattice grid with a
 * check box in each row, and it sets one field of each selected issue at a time.
 */
export default class IssueTable extends Component<Signature> {
  @service declare tracker: TrackerService

  @tracked expanded: Expanded = true
  @tracked selected: Record<string, boolean> = {}
  @tracked report = ''

  get label(): string {
    return this.args.sheet
      ? `Sheet of the issues of ${this.args.team}`
      : `Issues of ${this.args.team}`
  }

  get data(): readonly IssueRow[] {
    return this.args.sheet ? this.args.rows : issueTree(this.args.rows)
  }

  get visibility(): Record<string, boolean> {
    return Object.fromEntries(
      IssueColumn.values.map(column => [column.value, this.args.columns.includes(column)]),
    )
  }

  get state(): GridState {
    return this.args.sheet
      ? { rowSelection: this.selected, columnVisibility: this.visibility }
      : { expanded: this.expanded, columnVisibility: this.visibility }
  }

  onStateChange = (state: GridState): void => {
    const expanded = state['expanded'] as Expanded | undefined
    if (expanded !== undefined && expanded !== this.expanded) this.expanded = expanded
    const selected = state['rowSelection'] as Record<string, boolean> | undefined
    if (selected !== undefined && selected !== this.selected) this.selected = selected
  }

  /** The IDs of the selected rows that the filters show. */
  get selectedIds(): string[] {
    const shown = new Set(this.args.rows.map(row => row.id))
    return Object.keys(this.selected).filter(id => this.selected[id] && shown.has(id))
  }

  get selectedText(): string {
    const count = this.selectedIds.length
    return `${count} ${count === 1 ? 'issue' : 'issues'} selected`
  }

  get none(): boolean {
    return this.selectedIds.length === 0
  }

  get states() {
    return this.args.workflow.filter(state => !RELEASE.includes(state.category))
  }

  get priorities() {
    return Priority.values.map(priority => ({
      value: priority.value,
      text: PRIORITY.get(priority)?.name ?? 'No priority',
    }))
  }

  get assignees() {
    return groupKeys(this.args.rows, IssueDimension.Assignee).map(value => ({
      value,
      text: keyLabel(IssueDimension.Assignee, value, this.args.workflow),
    }))
  }

  #apply(field: BulkEdit['field'], value: string | null, words: string): void {
    const ids = this.selectedIds
    const keys = new Map(this.args.rows.map(row => [row.id, row.display]))
    const report = this.tracker.bulkSet(ids, { field, value }, words)
    this.report = report ? bulkWords(report, id => keys.get(id) ?? id) : ''
  }

  setState = (value: string) => {
    if (value) this.#apply('state', value, `the state of ${this.selectedText}`)
  }

  setPriority = (value: string) => {
    if (value) this.#apply('priority', value, `the priority of ${this.selectedText}`)
  }

  setAssignee = (value: string) => {
    if (value)
      this.#apply('assignee', value === NONE ? null : value, `the assignee of ${this.selectedText}`)
  }

  <template>
    {{#if @sheet}}
      <div class='kiln-issues-bulk' role='group' aria-label='Bulk edit'>
        <span class='kiln-muted' data-test-kiln-issues-selected>{{this.selectedText}}</span>
        <div class='kiln-issue-point-field'>
          <Label for='kiln-bulk-state'>Set the state</Label>
          <NativeSelect
            id='kiln-bulk-state'
            @value=''
            @onValueChange={{this.setState}}
            disabled={{this.none}}
            as |s|
          >
            <s.Option @value=''>–</s.Option>
            {{#each this.states as |state|}}
              <s.Option @value={{state.id}}>{{state.name}}</s.Option>
            {{/each}}
          </NativeSelect>
        </div>
        <div class='kiln-issue-point-field'>
          <Label for='kiln-bulk-priority'>Set the priority</Label>
          <NativeSelect
            id='kiln-bulk-priority'
            @value=''
            @onValueChange={{this.setPriority}}
            disabled={{this.none}}
            as |s|
          >
            <s.Option @value=''>–</s.Option>
            {{#each this.priorities as |priority|}}
              <s.Option @value={{priority.value}}>{{priority.text}}</s.Option>
            {{/each}}
          </NativeSelect>
        </div>
        <div class='kiln-issue-point-field'>
          <Label for='kiln-bulk-assignee'>Set the assignee</Label>
          <NativeSelect
            id='kiln-bulk-assignee'
            @value=''
            @onValueChange={{this.setAssignee}}
            disabled={{this.none}}
            as |s|
          >
            <s.Option @value=''>–</s.Option>
            {{#each this.assignees as |assignee|}}
              <s.Option @value={{assignee.value}}>{{assignee.text}}</s.Option>
            {{/each}}
          </NativeSelect>
        </div>
      </div>
      {{#if this.report}}
        <Alert class='kiln-issues-bulk-report' as |alert|>
          <alert.Description data-test-kiln-issues-bulk-report>{{this.report}}</alert.Description>
        </Alert>
      {{/if}}
    {{/if}}
    <div class='kiln-tree kiln-issues-grid'>
      {{#if @sheet}}
        <LatticeGrid
          @data={{this.data}}
          @getRowId={{rowId}}
          @tableOptions={{SHEET_OPTIONS}}
          @state={{this.state}}
          @onStateChange={{this.onStateChange}}
          @label={{this.label}}
          @rowHeight={{44}}
          as |g|
        >
          <g.SelectionColumn />
          <g.Column @id='issue' @label='Issue' @size={{360}} @value={{issueText}} />
          <g.Column @id='state' @label='State' @size={{130}} @value={{stateText}} />
          <g.Column @id='priority' @label='Priority' @size={{110}} @value={{priorityText}} />
          <g.Column @id='estimate' @label='Estimate' @size={{120}} @value={{estimateText}} />
          <g.Column @id='assignee' @label='Assignee' @size={{130}} @value={{assigneeText}} />
          <g.Column @id='project' @label='Project' @size={{170}} @value={{projectText}} />
          <g.Column @id='cycle' @label='Cycle' @size={{110}} @value={{cycleText}} />
        </LatticeGrid>
      {{else}}
        <LatticeGrid
          @data={{this.data}}
          @getRowId={{rowId}}
          @features={{FEATURES}}
          @tableOptions={{TREE_OPTIONS}}
          @state={{this.state}}
          @onStateChange={{this.onStateChange}}
          @label={{this.label}}
          @rowHeight={{44}}
          as |g|
        >
          <g.Column @id='issue' @label='Issue' @size={{400}} @value={{issueText}} />
          <g.Column @id='state' @label='State' @size={{130}} @value={{stateText}} />
          <g.Column @id='priority' @label='Priority' @size={{110}} @value={{priorityText}} />
          <g.Column @id='estimate' @label='Estimate' @size={{120}} @value={{estimateText}} />
          <g.Column @id='assignee' @label='Assignee' @size={{130}} @value={{assigneeText}} />
          <g.Column @id='project' @label='Project' @size={{170}} @value={{projectText}} />
          <g.Column @id='cycle' @label='Cycle' @size={{110}} @value={{cycleText}} />
        </LatticeGrid>
      {{/if}}
    </div>
  </template>
}
