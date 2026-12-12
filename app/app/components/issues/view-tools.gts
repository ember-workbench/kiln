import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { Button, Input, Label, NativeSelect, ToggleGroup } from '@ember-joinery/ember'
import {
  groupKeys,
  IssueColumn,
  IssueDimension,
  type IssueRow,
  type SavedView,
  type ViewFilters,
  type WorkflowState,
} from '@kiln/tracker-docs'
import { IssuesView } from 'kiln/enums'
import { fieldName, keyLabel } from './text.ts'
import type { ViewState } from './view-state.ts'

interface Signature {
  Args: {
    state: ViewState
    /** The issues before the filters: the choices of each filter come from them. */
    rows: readonly IssueRow[]
    workflow: readonly WorkflowState[]
    views: readonly SavedView[]
    login: string
    onSave: (name: string, owner: string | null) => void
    onDelete: (view: SavedView) => void
    /** The choices of the filter on custom fields, "Size: M" (Tracker WI-26). Empty: no filter. */
    fieldOptions?: readonly { value: string; text: string }[]
  }
  Element: HTMLDivElement
}

const FILTERS: readonly [keyof ViewFilters, IssueDimension, string][] = [
  ['assignee', IssueDimension.Assignee, 'Assignee filter'],
  ['priority', IssueDimension.Priority, 'Priority filter'],
  ['cycle', IssueDimension.Cycle, 'Cycle filter'],
]

const SWIMLANES = IssueDimension.values.filter(d => d !== IssueDimension.State)
const viewName = (view: SavedView) => (view.owner === null ? `${view.name} (team)` : view.name)

/**
 * The tools of the views of the issues (Kiln Tracker WI-20, FR-21): the saved views, the filters,
 * the groups of the list, the swimlanes of the board, the columns of the table and the sheet, and
 * the save of the view now for this person or for the team.
 */
export default class ViewTools extends Component<Signature> {
  @tracked name = ''
  @tracked forTeam = false

  get filters() {
    return FILTERS.map(([key, dimension, label]) => ({
      key,
      label,
      value: this.args.state.filters[key][0] ?? '',
      options: groupKeys(this.args.rows, dimension).map(value => ({
        value,
        text: keyLabel(dimension, value, this.args.workflow),
      })),
    }))
  }

  get fieldFilter(): string {
    return this.args.state.fields[0] ?? ''
  }

  setFieldFilter = (value: string) => {
    this.args.state.fields = value ? [value] : []
  }

  get isList() {
    return this.args.state.layout === IssuesView.List
  }

  get isBoard() {
    return this.args.state.layout === IssuesView.Board
  }

  get hasColumns() {
    return !this.isList && !this.isBoard
  }

  get columns(): string[] {
    return this.args.state.columns.map(column => column.value)
  }

  get current(): SavedView | null {
    return this.args.views.find(view => view.id === this.args.state.saved) ?? null
  }

  get cannotSave() {
    return this.name.trim() === ''
  }

  pickView = (id: string) => {
    this.args.state.open(this.args.views.find(view => view.id === id) ?? null)
  }

  setFilter = (key: keyof ViewFilters, value: string) => {
    this.args.state.filters = { ...this.args.state.filters, [key]: value ? [value] : [] }
  }

  setGroup = (value: string) => {
    this.args.state.group = IssueDimension.valueFor(value) ?? IssueDimension.State
  }

  setSwimlanes = (value: string) => {
    this.args.state.swimlanes = IssueDimension.valueFor(value) ?? null
  }

  setColumns = (value: string | string[]) => {
    const values = Array.isArray(value) ? value : [value]
    // The order of the enum, so a view keeps the order of the table.
    this.args.state.columns = IssueColumn.values.filter(column => values.includes(column.value))
  }

  setName = (value: string) => {
    this.name = value
  }

  setScope = (value: string) => {
    this.forTeam = value === 'team'
  }

  save = (event: Event) => {
    event.preventDefault()
    if (this.cannotSave) return
    this.args.onSave(this.name.trim(), this.forTeam ? null : this.args.login)
    this.name = ''
  }

  delete = () => {
    if (this.current) this.args.onDelete(this.current)
  }

  <template>
    <div
      class='kiln-issues-view-tools'
      role='group'
      aria-label='Views'
      data-test-kiln-issues-view-tools
      ...attributes
    >
      <div class='kiln-issue-point-field'>
        <Label for='kiln-saved-view'>Saved view</Label>
        <NativeSelect
          id='kiln-saved-view'
          @value={{@state.saved}}
          @onValueChange={{this.pickView}}
          as |s|
        >
          <s.Option @value='' data-test-kiln-saved-view-option>All issues</s.Option>
          {{#each @views as |view|}}
            <s.Option @value={{view.id}} data-test-kiln-saved-view-option>{{viewName
                view
              }}</s.Option>
          {{/each}}
        </NativeSelect>
      </div>
      {{#each this.filters as |filter|}}
        <div class='kiln-issue-point-field'>
          <Label for='kiln-filter-{{filter.key}}'>{{filter.label}}</Label>
          <NativeSelect
            id='kiln-filter-{{filter.key}}'
            @value={{filter.value}}
            @onValueChange={{fn this.setFilter filter.key}}
            as |s|
          >
            <s.Option @value=''>Any</s.Option>
            {{#each filter.options as |option|}}
              <s.Option @value={{option.value}}>{{option.text}}</s.Option>
            {{/each}}
          </NativeSelect>
        </div>
      {{/each}}
      {{#if @fieldOptions.length}}
        <div class='kiln-issue-point-field'>
          <Label for='kiln-filter-field'>Field filter</Label>
          <NativeSelect
            id='kiln-filter-field'
            @value={{this.fieldFilter}}
            @onValueChange={{this.setFieldFilter}}
            as |s|
          >
            <s.Option @value=''>Any</s.Option>
            {{#each @fieldOptions as |option|}}
              <s.Option @value={{option.value}}>{{option.text}}</s.Option>
            {{/each}}
          </NativeSelect>
        </div>
      {{/if}}
      {{#if this.isList}}
        <div class='kiln-issue-point-field'>
          <Label for='kiln-group-by'>Group by</Label>
          <NativeSelect
            id='kiln-group-by'
            @value={{@state.group.value}}
            @onValueChange={{this.setGroup}}
            as |s|
          >
            {{#each IssueDimension.values as |dimension|}}
              <s.Option @value={{dimension.value}}>{{fieldName dimension}}</s.Option>
            {{/each}}
          </NativeSelect>
        </div>
      {{/if}}
      {{#if this.isBoard}}
        <div class='kiln-issue-point-field'>
          <Label for='kiln-swimlanes'>Swimlanes</Label>
          <NativeSelect
            id='kiln-swimlanes'
            @value={{if @state.swimlanes @state.swimlanes.value ''}}
            @onValueChange={{this.setSwimlanes}}
            as |s|
          >
            <s.Option @value=''>None</s.Option>
            {{#each SWIMLANES as |dimension|}}
              <s.Option @value={{dimension.value}}>{{fieldName dimension}}</s.Option>
            {{/each}}
          </NativeSelect>
        </div>
      {{/if}}
      {{#if this.hasColumns}}
        <ToggleGroup
          @type='multiple'
          @value={{this.columns}}
          @onValueChange={{this.setColumns}}
          @variant='outline'
          @size='sm'
          aria-label='Columns'
          as |g|
        >
          {{#each IssueColumn.values as |column|}}
            <g.Item @value={{column.value}}>{{fieldName column}}</g.Item>
          {{/each}}
        </ToggleGroup>
      {{/if}}
      <form class='kiln-issues-save-view' {{on 'submit' this.save}}>
        <div class='kiln-issue-point-field'>
          <Label for='kiln-view-name'>Name of the view</Label>
          <Input id='kiln-view-name' @value={{this.name}} @onValueChange={{this.setName}} />
        </div>
        <div class='kiln-issue-point-field'>
          <Label for='kiln-view-scope'>Save for</Label>
          <NativeSelect
            id='kiln-view-scope'
            @value={{if this.forTeam 'team' 'me'}}
            @onValueChange={{this.setScope}}
            as |s|
          >
            <s.Option @value='me'>Only me</s.Option>
            <s.Option @value='team'>The team</s.Option>
          </NativeSelect>
        </div>
        <Button @size='sm' type='submit' disabled={{this.cannotSave}}>Save view</Button>
        {{#if this.current}}
          {{! A Joinery Button sets no type, so in a form it is a submit button. }}
          <Button @size='sm' @variant='outline' type='button' {{on 'click' this.delete}}>Delete view</Button>
        {{/if}}
      </form>
    </div>
  </template>
}
