// The board, the table, the sheet and the saved views of the issues (Kiln Tracker WI-20,
// FR-21): pure reads of the rows, and the bulk edit of the sheet. The app gives the words.
import type { JsonValue } from '@dovetail-ts/crdt'
import { DocProblem, IssueColumn, IssueDimension, Priority, ViewLayout } from './enums.ts'
import { readSavedView, type IssueField, type ViewFiltersWire } from './schema.ts'
import { DocRefused, type Author, type TeamDoc } from './team-doc.ts'
import type { IssueRow } from './views.ts'

/** The key of a group or a swimlane of the rows with no value, for example no assignee. */
export const NONE = '-'

/** The filters of a view: each list keeps the rows with one of its values. Empty keeps all. */
export type ViewFilters = ViewFiltersWire

export const NO_FILTERS: ViewFilters = {
  state: [],
  assignee: [],
  priority: [],
  project: [],
  cycle: [],
}

/** The value of a row for a dimension, or NONE. */
export function valueOf(row: IssueRow, dimension: IssueDimension): string {
  switch (dimension) {
    case IssueDimension.State:
      return row.state
    case IssueDimension.Priority:
      return row.priority.value
    case IssueDimension.Assignee:
      return row.assignee ?? NONE
    case IssueDimension.Project:
      return row.project ?? NONE
    default:
      return row.cycle ?? NONE
  }
}

const PRIORITY_ORDER = [
  Priority.Urgent,
  Priority.High,
  Priority.Medium,
  Priority.Low,
  Priority.None,
]

/**
 * Each key of the rows for a dimension, with NONE last. A board drops a card whose swimlane is
 * not in its list, so the keys come from the rows. The priorities keep their order; the other
 * keys are in alphabetical order. `more` adds keys that no row has, for example an empty project.
 */
export function groupKeys(
  rows: readonly IssueRow[],
  dimension: IssueDimension,
  more: readonly string[] = [],
): string[] {
  const keys = new Set([...rows.map(row => valueOf(row, dimension)), ...more])
  if (dimension === IssueDimension.Priority)
    return PRIORITY_ORDER.map(p => p.value).filter(key => keys.has(key))
  const sorted = [...keys].filter(key => key !== NONE).sort()
  return keys.has(NONE) ? [...sorted, NONE] : sorted
}

const FILTERED: readonly [keyof ViewFilters, IssueDimension][] = [
  ['state', IssueDimension.State],
  ['assignee', IssueDimension.Assignee],
  ['priority', IssueDimension.Priority],
  ['project', IssueDimension.Project],
  ['cycle', IssueDimension.Cycle],
]

/** The rows that each filter of a view keeps. */
export function filterRows(rows: readonly IssueRow[], filters: ViewFilters): IssueRow[] {
  return rows.filter(row =>
    FILTERED.every(
      ([name, dimension]) =>
        filters[name].length === 0 || filters[name].includes(valueOf(row, dimension)),
    ),
  )
}

/** A row of the table with its sub-issues. */
export type IssueTreeRow = IssueRow & { children: IssueTreeRow[] }

/**
 * The rows as a tree: each sub-issue under its parent (the field `parent`), in the order of the
 * rows. A row whose parent is not in the rows is a root. The server does not refuse a loop of
 * parents that two peers make offline, so a row in a loop is a root too, and no row is lost.
 */
export function issueTree(rows: readonly IssueRow[]): IssueTreeRow[] {
  const byId = new Map(rows.map(row => [row.id, row]))
  const inLoop = (row: IssueRow) => {
    const seen = new Set<string>()
    for (let at: IssueRow | undefined = row; at?.parent; at = byId.get(at.parent)) {
      if (seen.has(at.id)) return true
      seen.add(at.id)
    }
    return false
  }
  const isRoot = (row: IssueRow) => !row.parent || !byId.has(row.parent) || inLoop(row)
  const placed = new Set<string>()
  const node = (row: IssueRow): IssueTreeRow => {
    placed.add(row.id)
    const children = rows.filter(child => child.parent === row.id && !placed.has(child.id))
    children.forEach(child => placed.add(child.id))
    return { ...row, children: children.map(node) }
  }
  const tree: IssueTreeRow[] = []
  // One root at a time: a root of a loop places the other rows of the loop under it.
  for (const row of rows) if (isRoot(row) && !placed.has(row.id)) tree.push(node(row))
  return tree
}

/** A saved view, as the app reads it. */
export interface SavedView {
  id: string
  name: string
  owner: string | null
  layout: ViewLayout
  group: IssueDimension
  swimlanes: IssueDimension | null
  columns: IssueColumn[]
  filters: ViewFilters
  /** The filters on custom fields, as `<field id>=<value>` (FR-29). */
  fields: string[]
  by: string
  at: number
}

/**
 * The views that `login` sees: each view of the team and the views of that person, by name. The
 * team document holds the views of each person, so the other members can read them in the data.
 */
export function savedViews(doc: TeamDoc, login: string): SavedView[] {
  return doc.doc
    .map('views')
    .entries()
    .flatMap(([id, raw]) => {
      const view = readSavedView(raw)
      if (!view || (view.owner !== null && view.owner !== login)) return []
      return [
        {
          id,
          name: view.name,
          owner: view.owner,
          layout: ViewLayout.valueFor(view.layout)!,
          group: IssueDimension.valueFor(view.group)!,
          swimlanes: view.swimlanes === null ? null : IssueDimension.valueFor(view.swimlanes)!,
          columns: view.columns.map(column => IssueColumn.valueFor(column)!),
          filters: {
            state: [...view.filters.state],
            assignee: [...view.filters.assignee],
            priority: [...view.filters.priority],
            project: [...view.filters.project],
            cycle: [...view.filters.cycle],
          },
          fields: [...view.fields],
          by: view.by,
          at: view.at,
        },
      ]
    })
    .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1))
}

/** One field of the bulk edit of the sheet. A change of state goes through `move`. */
export interface BulkEdit {
  field: Exclude<IssueField, 'key' | 'createdAt' | 'createdBy' | 'rank'>
  value: JsonValue
}

export interface BulkReport {
  changed: string[]
  refused: { id: string; problem: DocProblem }[]
}

/**
 * Sets one field of each issue of `ids` (the sheet, FR-21). Each issue is its own write, so the
 * document refuses only the issues that break a rule, and the report names them. An issue that
 * is in the state already is not in the report.
 */
export function bulkSet(
  doc: TeamDoc,
  ids: readonly string[],
  edit: BulkEdit,
  author: Author,
): BulkReport {
  const report: BulkReport = { changed: [], refused: [] }
  for (const id of ids) {
    // The history only grows, so a move to the same state would stay in it for ever.
    if (edit.field === 'state' && doc.issue(id)?.state === edit.value) continue
    try {
      doc.set(id, edit.field, edit.value, author)
      report.changed.push(id)
    } catch (error) {
      if (!(error instanceof DocRefused)) throw error
      report.refused.push({ id, problem: error.problems[0]?.problem ?? DocProblem.BadValue })
    }
  }
  return report
}
