// The view of the issues now (Kiln Tracker WI-20, FR-21): the surface, the filters, the groups
// of the list, the swimlanes of the board and the columns of the table. A saved view sets them.
import { tracked } from '@glimmer/tracking'
import {
  IssueColumn,
  IssueDimension,
  NO_FILTERS,
  ViewLayout,
  type SavedView,
  type SavedViewInput,
  type ViewFilters,
} from '@kiln/tracker-docs'
import { IssuesView } from 'kiln/enums'

/** The columns of a new view. */
export const DEFAULT_COLUMNS: readonly IssueColumn[] = [
  IssueColumn.State,
  IssueColumn.Priority,
  IssueColumn.Estimate,
  IssueColumn.Assignee,
]

export class ViewState {
  @tracked layout: IssuesView = IssuesView.List
  @tracked filters: ViewFilters = NO_FILTERS
  /** The filters on custom fields, as `<field id>=<value>` (Tracker WI-26, FR-29). */
  @tracked fields: readonly string[] = []
  @tracked group: IssueDimension = IssueDimension.State
  @tracked swimlanes: IssueDimension | null = null
  @tracked columns: readonly IssueColumn[] = DEFAULT_COLUMNS
  /** The ID of the saved view now, or '' for "All issues". */
  @tracked saved = ''

  /** Opens a saved view, or the default view with no view. */
  open(view: SavedView | null): void {
    this.saved = view?.id ?? ''
    this.layout = IssuesView.valueFor(view?.layout.value ?? '') ?? IssuesView.List
    this.filters = view?.filters ?? NO_FILTERS
    this.fields = view?.fields ?? []
    this.group = view?.group ?? IssueDimension.State
    this.swimlanes = view?.swimlanes ?? null
    this.columns = view?.columns ?? DEFAULT_COLUMNS
  }

  /** The view now as a saved view, for `owner` (a login) or for the team (null). */
  input(name: string, owner: string | null): SavedViewInput {
    return {
      name,
      owner,
      layout: ViewLayout.valueFor(this.layout.value) ?? ViewLayout.List,
      group: this.group,
      swimlanes: this.swimlanes,
      columns: this.columns,
      filters: this.filters,
      fields: this.fields,
    }
  }
}
