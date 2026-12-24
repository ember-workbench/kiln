// The rows of Files changed (FR-12): one flat list for the virtual scroll of Lattice. Each file
// gives a row for its name, then its hunks and lines, with the threads and the annotations of the
// checks after the line that they are on.
import type { Annotation, Checks } from './checks.ts'
import {
  fileTree,
  hideWhitespace,
  splitRows,
  type DiffFile,
  type DiffLine,
  type SplitSide,
  type TreeNode,
} from './diff.ts'
import type { FrameCommit, PrFrame, Thread } from './model.ts'
import { DiffView } from './enums.ts'

interface Base {
  /** Unique in the list, and the same for the same row after a change of the marks. */
  id: string
  /** The index of the file of the row. */
  file: number
}

export type DiffRow =
  | (Base & {
      kind: 'file'
      path: string
      previousPath: string | null
      status: DiffFile['status']
      additions: number
      deletions: number
      url: string
      /** The open threads of the file. */
      threads: number
      annotations: number
    })
  | (Base & { kind: 'nopatch'; url: string })
  | (Base & { kind: 'hunk' | 'note'; text: string })
  | (Base & { kind: 'line'; line: DiffLine })
  | (Base & { kind: 'pair'; left: SplitSide | null; right: SplitSide | null })
  /** `at` is the line that the thread is on in the diff, or null under the name of the file. */
  | (Base & { kind: 'thread'; thread: Thread; at: number | null })
  | (Base & { kind: 'annotation'; annotation: Annotation })

export interface DiffOptions {
  view: DiffView
  hideWhitespace: boolean
  /** The threads of the pull request. Only the diff of all the changes has them. */
  threads?: Thread[]
  /** The annotations of the checks on the head. */
  annotations?: Annotation[]
}

/** Two jobs of a matrix give the same annotation: `copy` is 1 for the first one, then 2, 3 and on. */
type Mark =
  { kind: 'thread'; thread: Thread } | { kind: 'annotation'; annotation: Annotation; copy: number }

/** The side and the line of a mark: a thread has its side, an annotation is on the head. */
function markPlace(mark: Mark): { side: 'LEFT' | 'RIGHT'; line: number } | null {
  if (mark.kind === 'annotation') return { side: 'RIGHT', line: mark.annotation.endLine }
  const { thread } = mark
  return thread.outdated || thread.line === null ? null : { side: thread.side, line: thread.line }
}

const sideKey = (side: 'LEFT' | 'RIGHT', line: number) => `${side}:${line}`

function lineKeys(line: DiffLine): string[] {
  if (line.kind === 'del') return [sideKey('LEFT', line.old!)]
  if (line.kind === 'add') return [sideKey('RIGHT', line.new!)]
  if (line.kind === 'context') return [sideKey('LEFT', line.old!), sideKey('RIGHT', line.new!)]
  return []
}

/** The keys of the lines that a row shows: `LEFT:n` for the base, `RIGHT:n` for the head. */
function keysOf(row: DiffRow): string[] {
  if (row.kind === 'line') return lineKeys(row.line)
  if (row.kind === 'pair')
    return [
      ...(row.left ? [sideKey('LEFT', row.left.num)] : []),
      ...(row.right ? [sideKey('RIGHT', row.right.num)] : []),
    ]
  return []
}

const annotationKey = ({ endLine, title, message }: Annotation) =>
  `${endLine}:${title ?? ''}:${message}`

function markRow(mark: Mark, file: number, at: number | null): DiffRow {
  if (mark.kind === 'thread')
    return { id: `${file}:t:${mark.thread.id}`, file, kind: 'thread', thread: mark.thread, at }
  const { annotation, copy } = mark
  const id = `${file}:a${copy === 1 ? '' : copy}:${annotationKey(annotation)}`
  return { id, file, kind: 'annotation', annotation }
}

/** The rows of the lines of one file, in the view. */
function lineRows(file: DiffFile, index: number, options: DiffOptions): DiffRow[] {
  const lines = options.hideWhitespace ? hideWhitespace(file.lines) : file.lines
  if (options.view === DiffView.Unified)
    return lines.map((line, n): DiffRow => {
      const id = `${index}:${n}`
      return line.kind === 'hunk' || line.kind === 'note'
        ? { id, file: index, kind: line.kind, text: line.text }
        : { id, file: index, kind: 'line', line }
    })
  return splitRows(lines).map((row, n): DiffRow => {
    const id = `${index}:${n}`
    return row.kind === 'pair'
      ? { id, file: index, kind: 'pair', left: row.left, right: row.right }
      : { id, file: index, kind: row.kind, text: row.text }
  })
}

/** The marks of each file, by path: the threads, then the annotations. */
function marksByPath(options: DiffOptions): Map<string, Mark[]> {
  const marks = new Map<string, Mark[]>()
  const add = (path: string, mark: Mark) => marks.set(path, [...(marks.get(path) ?? []), mark])
  for (const thread of options.threads ?? []) add(thread.path, { kind: 'thread', thread })
  const copies = new Map<string, number>()
  for (const annotation of options.annotations ?? []) {
    const key = `${annotation.path}:${annotationKey(annotation)}`
    const copy = (copies.get(key) ?? 0) + 1
    copies.set(key, copy)
    add(annotation.path, { kind: 'annotation', annotation, copy })
  }
  return marks
}

/** The marks of each line. The marks of no line that shows go `under` the name of the file. */
function placeMarks(marks: Mark[], lines: DiffRow[]) {
  const shown = new Set(lines.flatMap(keysOf))
  const atLine = new Map<string, Mark[]>()
  const under: Mark[] = []
  for (const mark of marks) {
    const place = markPlace(mark)
    const key = place === null ? null : sideKey(place.side, place.line)
    if (key === null || !shown.has(key)) under.push(mark)
    else atLine.set(key, [...(atLine.get(key) ?? []), mark])
  }
  return { atLine, under }
}

function fileRow(file: DiffFile, index: number, marks: Mark[]): DiffRow {
  return {
    id: `${index}:file`,
    file: index,
    kind: 'file',
    path: file.path,
    previousPath: file.previousPath,
    status: file.status,
    additions: file.additions,
    deletions: file.deletions,
    url: file.url,
    threads: marks.filter(mark => mark.kind === 'thread' && !mark.thread.resolved).length,
    annotations: marks.filter(mark => mark.kind === 'annotation').length,
  }
}

/** The rows of the marks of one line. A line of context has two keys: its marks come once. */
function takeMarkRows(row: DiffRow, atLine: Map<string, Mark[]>): DiffRow[] {
  return keysOf(row).flatMap(key => {
    const here = atLine.get(key) ?? []
    atLine.delete(key)
    const line = Number(key.split(':')[1])
    return here.map(mark => markRow(mark, row.file, line))
  })
}

/** The rows of the diff, with each mark after its line, or under the file when no line shows it. */
export function diffRows(files: DiffFile[], options: DiffOptions): DiffRow[] {
  const marksOf = marksByPath(options)
  const rows: DiffRow[] = []
  files.forEach((file, index) => {
    const marks = marksOf.get(file.path) ?? []
    const lines = lineRows(file, index, options)
    const { atLine, under } = placeMarks(marks, lines)
    rows.push(fileRow(file, index, marks))
    for (const mark of under) rows.push(markRow(mark, index, null))
    if (file.noPatch)
      rows.push({ id: `${index}:nopatch`, file: index, kind: 'nopatch', url: file.url })
    for (const row of lines) {
      rows.push(row)
      if (atLine.size > 0) rows.push(...takeMarkRows(row, atLine))
    }
  })
  return rows
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** The marks of a file in words, for example "1 open thread, 2 annotations", or "" for none. */
export function marksText(counts: { threads: number; annotations: number }): string {
  return [
    ...(counts.threads > 0 ? [plural(counts.threads, 'open thread')] : []),
    ...(counts.annotations > 0 ? [plural(counts.annotations, 'annotation')] : []),
  ].join(', ')
}

/** The files in the order of the file tree, so that j goes down the tree. */
export function inTreeOrder(files: DiffFile[]): DiffFile[] {
  const byPath = new Map(files.map(file => [file.path, file]))
  const paths: string[] = []
  const walk = (nodes: TreeNode[]) => {
    for (const node of nodes) {
      if (node.kind === 'file') paths.push(node.path)
      else walk(node.children)
    }
  }
  walk(fileTree(files.map(file => file.path)))
  return paths.map(path => byPath.get(path)!)
}

/** The index of the row of each file: the keys j and k go to them. */
export function fileStarts(rows: DiffRow[]): number[] {
  return rows.flatMap((row, index) => (row.kind === 'file' ? [index] : []))
}

/** A row on the screen: its row, its index and its start, with the style that places it. */
export interface RowView<S> {
  id: string
  index: number
  row: DiffRow
  start: number
  style: S
}

/** An item of the virtual scroll: the index, the key and the start of a row on the screen. */
export interface ScrollItem {
  index: number
  key: string | number | bigint
  start: number
}

/**
 * The views of the rows on the screen, by id. A row with the same index and start keeps its view
 * of `last`: a new object makes Glimmer update the whole row, so a scroll then draws all the rows,
 * not only the new ones (NFR-5). An item with a key of an old list of rows has no view.
 */
export function rowViews<S>(
  rows: DiffRow[],
  items: readonly ScrollItem[],
  last: ReadonlyMap<string, RowView<S>>,
  style: (start: number) => S,
): Map<string, RowView<S>> {
  const views = new Map<string, RowView<S>>()
  for (const item of items) {
    const row = rows[item.index]
    if (row === undefined || row.id !== String(item.key)) continue
    const old = last.get(row.id)
    const same = old?.row === row && old.index === item.index && old.start === item.start
    views.set(
      row.id,
      same
        ? old
        : { id: row.id, index: item.index, row, start: item.start, style: style(item.start) },
    )
  }
  return views
}

/** The views of the last render: each render gives the rows on the screen with `rowViews`. */
export class RowViewCache<S> {
  readonly #style: (start: number) => S
  #last = new Map<string, RowView<S>>()

  constructor(style: (start: number) => S) {
    this.#style = style
  }

  views(rows: DiffRow[], items: readonly ScrollItem[]): RowView<S>[] {
    this.#last = rowViews(rows, items, this.#last, this.#style)
    return [...this.#last.values()]
  }
}

/** A line of one side of the diff: the head (RIGHT) or the base (LEFT). */
export interface PlaceLine {
  side: 'LEFT' | 'RIGHT'
  number: number
}

/** A place in the diff: a file, and a line of it or null for the top of the file (FR-25). */
export interface Place {
  path: string
  line: PlaceLine | null
}

const sideLine = (side: 'LEFT' | 'RIGHT', number: number | null | undefined) =>
  number === null || number === undefined ? null : { side, number }

/**
 * The line of a row: the head, or the base for a line that only the base has. A thread gives the
 * line that it is on.
 */
function lineOf(row: DiffRow): PlaceLine | null {
  if (row.kind === 'line') return sideLine('RIGHT', row.line.new) ?? sideLine('LEFT', row.line.old)
  if (row.kind === 'pair')
    return sideLine('RIGHT', row.right?.num) ?? sideLine('LEFT', row.left?.num)
  if (row.kind === 'thread') return sideLine(row.thread.side, row.at)
  return null
}

/** The place of a row, or null for an index out of the rows. */
export function placeOf(rows: DiffRow[], index: number): Place | null {
  const row = rows[index]
  if (row === undefined) return null
  const head = rows.find(entry => entry.kind === 'file' && entry.file === row.file)
  if (head?.kind !== 'file') return null
  return { path: head.path, line: lineOf(row) }
}

/** The row of a place: its line, else the row of its file. Null when the diff has no such file. */
export function rowOfPlace(rows: DiffRow[], place: Place): number | null {
  const start = rows.findIndex(row => row.kind === 'file' && row.path === place.path)
  if (start < 0) return null
  const { line } = place
  if (line === null) return start
  const file = rows[start]!.file
  const key = sideKey(line.side, line.number)
  for (let index = start + 1; index < rows.length && rows[index]!.file === file; index++)
    if (keysOf(rows[index]!).includes(key)) return index
  return start
}

/** A line in the route: `44` for the head, `L12` for the base. */
export function lineParam(line: PlaceLine | null): string | null {
  if (line === null) return null
  return line.side === 'RIGHT' ? String(line.number) : `L${line.number}`
}

export function parseLine(param: string | null | undefined): PlaceLine | null {
  const match = /^(L?)([1-9]\d*)$/.exec(param ?? '')
  if (match === null) return null
  return { side: match[1] === 'L' ? 'LEFT' : 'RIGHT', number: Number(match[2]) }
}

/** The annotations of all the jobs of the checks. */
export function annotationsOf(checks: Checks): Annotation[] {
  return checks.groups.flatMap(group => group.jobs.flatMap(job => job.annotations))
}

export interface RangeOption {
  value: string
  text: string
}

/** The range menu: all the changes, then each commit, oldest first (FR-12). */
export function rangeOptions(frame: PrFrame): RangeOption[] {
  const files = frame.counts.files
  return [
    { value: 'all', text: `All changes (${files} ${files === 1 ? 'file' : 'files'})` },
    ...frame.commits.map(commit => ({
      value: commit.short,
      text: `${commit.short} ${commit.headline}`,
    })),
  ]
}

/** The commit of a range, or null for all the changes (no range, `all` or an unknown commit). */
export function rangeCommit(frame: PrFrame, range: string | null): FrameCommit | null {
  if (range === null || range === 'all') return null
  return frame.commits.find(commit => commit.short === range) ?? null
}
