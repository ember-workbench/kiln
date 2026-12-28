import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import {
  Button,
  Icon,
  Input,
  Label,
  NativeSelect,
  Popover,
  ToggleGroup,
} from '@ember-joinery/ember'
import {
  groupKeys,
  IssueColumn,
  IssueDimension,
  type IssueRow,
  type SavedView,
  type ViewFilters,
  type WorkflowState,
} from '@kiln/tracker-docs'
import { Bookmark, Trash2, X } from 'lucide'
import { IssuesView } from 'kiln/enums'
import SelectField from './select-field.gts'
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

/** The filters: the key, the field, the name for a screen reader, and the choice with no filter. */
const FILTERS: readonly [keyof ViewFilters, IssueDimension, string, string][] = [
  ['assignee', IssueDimension.Assignee, 'Assignee filter', 'Any assignee'],
  ['priority', IssueDimension.Priority, 'Priority filter', 'Any priority'],
  ['project', IssueDimension.Project, 'Project filter', 'Any project'],
  ['cycle', IssueDimension.Cycle, 'Cycle filter', 'Any cycle'],
]

const choiceOf = (dimension: IssueDimension) => ({
  value: dimension.value,
  text: fieldName(dimension),
})
const GROUP_CHOICES = IssueDimension.values.map(choiceOf)
const SWIMLANE_CHOICES = GROUP_CHOICES.filter(c => c.value !== IssueDimension.State.value)
const SCOPES = [
  { value: 'me', text: 'Only me' },
  { value: 'team', text: 'The team' },
]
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
    return FILTERS.map(([key, dimension, label, blank]) => {
      const value = this.args.state.filters[key][0] ?? ''
      const keys = groupKeys(this.args.rows, dimension)
      // A saved view can filter by a value that no issue has now. The select shows it too.
      const all = value && !keys.includes(value) ? [...keys, value] : keys
      return {
        key,
        label,
        blank,
        value,
        options: all.map(option => ({
          value: option,
          text: keyLabel(dimension, option, this.args.workflow),
        })),
      }
    })
  }

  get fieldFilter(): string {
    return this.args.state.fields[0] ?? ''
  }

  setFieldFilter = (value: string) => {
    this.args.state.fields = value ? [value] : []
  }

  get fieldChoices() {
    return this.args.fieldOptions ?? []
  }

  get swimlanes(): string {
    return this.args.state.swimlanes?.value ?? ''
  }

  get scope(): string {
    return this.forTeam ? 'team' : 'me'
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

  clear = () => this.args.state.clear()

  save = (setOpen: (open: boolean) => void, event: Event) => {
    event.preventDefault()
    if (this.cannotSave) return
    this.args.onSave(this.name.trim(), this.forTeam ? null : this.args.login)
    this.name = ''
    setOpen(false)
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
      <div class='kiln-issues-tool'>
        <Label for='kiln-saved-view' class='kiln-sr-only'>Saved view</Label>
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
        {{#if this.current}}
          <Button
            @size='icon-sm'
            @variant='ghost'
            type='button'
            aria-label='Delete view'
            {{on 'click' this.delete}}
          ><Icon @icon={{Trash2}} @size={{16}} /></Button>
        {{/if}}
      </div>
      <div class='kiln-issues-filters'>
        {{#each this.filters as |filter|}}
          <SelectField
            @id='kiln-filter-{{filter.key}}'
            @label={{filter.label}}
            @quiet={{true}}
            @value={{filter.value}}
            @choices={{filter.options}}
            @blank={{filter.blank}}
            @onChange={{fn this.setFilter filter.key}}
            data-active={{if filter.value 'true'}}
          />
        {{/each}}
        {{#if this.fieldChoices.length}}
          <SelectField
            @id='kiln-filter-field'
            @label='Field filter'
            @quiet={{true}}
            @value={{this.fieldFilter}}
            @choices={{this.fieldChoices}}
            @blank='Any field'
            @onChange={{this.setFieldFilter}}
            data-active={{if this.fieldFilter 'true'}}
          />
        {{/if}}
        {{#if @state.filtered}}
          <Button @size='sm' @variant='ghost' type='button' {{on 'click' this.clear}}><Icon
              @icon={{X}}
              @size={{14}}
            />Clear filters</Button>
        {{/if}}
      </div>
      {{#if this.isList}}
        <SelectField
          @id='kiln-group-by'
          @label='Group by'
          @value={{@state.group.value}}
          @choices={{GROUP_CHOICES}}
          @onChange={{this.setGroup}}
        />
      {{/if}}
      {{#if this.isBoard}}
        <SelectField
          @id='kiln-swimlanes'
          @label='Swimlanes'
          @value={{this.swimlanes}}
          @choices={{SWIMLANE_CHOICES}}
          @blank='None'
          @onChange={{this.setSwimlanes}}
        />
      {{/if}}
      <Popover as |p|>
        <Button
          @size='sm'
          @variant='outline'
          type='button'
          class='kiln-issues-save-open'
          data-test-kiln-save-view-open
          {{p.trigger}}
        ><Icon @icon={{Bookmark}} @size={{14}} />Save view</Button>
        <p.Content @align='end'>
          <p.Header>
            <p.Title>Save this view</p.Title>
            <p.Description>It keeps the layout, the filters and the groups.</p.Description>
          </p.Header>
          <form class='kiln-issues-save-view' {{on 'submit' (fn this.save p.setOpen)}}>
            <div class='kiln-issue-point-field'>
              <Label for='kiln-view-name'>Name of the view</Label>
              <Input id='kiln-view-name' @value={{this.name}} @onValueChange={{this.setName}} />
            </div>
            <SelectField
              @id='kiln-view-scope'
              @label='Save for'
              @value={{this.scope}}
              @choices={{SCOPES}}
              @onChange={{this.setScope}}
            />
            <Button
              @size='sm'
              @variant='outline'
              type='submit'
              disabled={{this.cannotSave}}
            >Save</Button>
          </form>
        </p.Content>
      </Popover>
      {{#if this.hasColumns}}
        <ToggleGroup
          @type='multiple'
          @value={{this.columns}}
          @onValueChange={{this.setColumns}}
          @variant='outline'
          @size='sm'
          aria-label='Columns'
          class='kiln-issues-columns-picker'
          as |g|
        >
          {{#each IssueColumn.values as |column|}}
            <g.Item @value={{column.value}}>{{fieldName column}}</g.Item>
          {{/each}}
        </ToggleGroup>
      {{/if}}
    </div>
  </template>
}
