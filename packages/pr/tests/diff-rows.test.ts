import { describe, expect, it } from 'vitest'
import { prNode } from '@kiln/host'
import {
  diffFiles,
  diffRows,
  fileStarts,
  fromPrNode,
  inTreeOrder,
  lineParam,
  marksText,
  parseLine,
  placeOf,
  rowOfPlace,
  rangeOptions,
  rangeCommit,
  rowViews,
  RowViewCache,
  type Annotation,
  type DiffRow,
  type Thread,
  DiffView,
  AnnotationLevel,
} from '@kiln/pr'
import type { DiffEntry } from '@kiln/github'

const entry = (filename: string, patch: string | undefined, fields: Partial<DiffEntry> = {}) =>
  ({
    filename,
    status: 'modified',
    additions: 2,
    deletions: 1,
    ...(patch === undefined ? {} : { patch }),
    blob_url: `https://github.com/o/r/blob/abc/${filename}`,
    ...fields,
  }) as DiffEntry

const PATCH = [
  '@@ -1,4 +1,5 @@',
  ' const a = 1',
  '-const b = 2',
  '+const b = 3',
  '+const c = 4',
  ' const d = 5',
].join('\n')

const files = () => diffFiles([entry('src/a.ts', PATCH), entry('big.json', undefined)])

/** A row as one short text, for the tests. */
function text(row: DiffRow): string {
  switch (row.kind) {
    case 'file':
      return `file ${row.path} +${row.additions} -${row.deletions} marks ${marksText(row)}`
    case 'nopatch':
      return `nopatch ${row.url}`
    case 'hunk':
    case 'note':
      return `${row.kind} ${row.text}`
    case 'line':
      return `${row.line.kind} ${row.line.old ?? '.'} ${row.line.new ?? '.'} ${row.line.text}`
    case 'pair':
      return `pair ${row.left ? `${row.left.num} ${row.left.text}` : '-'} | ${row.right ? `${row.right.num} ${row.right.text}` : '-'}`
    case 'thread':
      return `thread ${row.thread.id} at ${row.at ?? 'none'}`
    case 'annotation':
      return `annotation ${row.annotation.path}:${row.annotation.line}`
  }
}

const thread = (fields: Partial<Thread>): Thread => ({
  id: 'T1',
  path: 'src/a.ts',
  line: 2,
  startLine: null,
  originalLine: 2,
  side: 'RIGHT',
  resolved: false,
  outdated: false,
  comments: [{ id: 'C1', author: 'octo-reviewer', body: 'Why 3?', at: '2026-12-04T09:00:00Z' }],
  total: 1,
  ...fields,
})

const annotation = (line: number): Annotation => ({
  path: 'src/a.ts',
  line,
  endLine: line,
  level: AnnotationLevel.Failure,
  title: 'a > b',
  message: 'AssertionError',
})

describe('diffRows (FR-12)', () => {
  it('gives a row for each file, then its hunks and lines, in the Unified view', () => {
    const rows = diffRows(files(), { view: DiffView.Unified, hideWhitespace: false })

    expect(rows.map(text)).toEqual([
      'file src/a.ts +2 -1 marks ',
      'hunk @@ -1,4 +1,5 @@',
      'context 1 1 const a = 1',
      'del 2 . const b = 2',
      'add . 2 const b = 3',
      'add . 3 const c = 4',
      'context 3 4 const d = 5',
      'file big.json +2 -1 marks ',
      'nopatch https://github.com/o/r/blob/abc/big.json',
    ])
    expect(new Set(rows.map(row => row.id)).size).toBe(rows.length)
    expect(rows.map(row => row.file)).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 1])
  })

  it('gives the base on the left and the head on the right in the Split view', () => {
    const rows = diffRows(files(), { view: DiffView.Split, hideWhitespace: false })

    expect(rows.slice(1, 6).map(text)).toEqual([
      'hunk @@ -1,4 +1,5 @@',
      'pair 1 const a = 1 | 1 const a = 1',
      'pair 2 const b = 2 | 2 const b = 3',
      'pair - | 3 const c = 4',
      'pair 3 const d = 5 | 4 const d = 5',
    ])
  })

  it('puts a thread after the line of its side, and an annotation after its line of the head', () => {
    const rows = diffRows(files(), {
      view: DiffView.Unified,
      hideWhitespace: false,
      threads: [thread({}), thread({ id: 'T2', side: 'LEFT', line: 2 })],
      annotations: [annotation(4)],
    })

    expect(rows.slice(0, 10).map(text)).toEqual([
      'file src/a.ts +2 -1 marks 2 open threads, 1 annotation',
      'hunk @@ -1,4 +1,5 @@',
      'context 1 1 const a = 1',
      'del 2 . const b = 2',
      'thread T2 at 2',
      'add . 2 const b = 3',
      'thread T1 at 2',
      'add . 3 const c = 4',
      'context 3 4 const d = 5',
      'annotation src/a.ts:4',
    ])
  })

  it('puts the marks on the same lines in the Split view', () => {
    const rows = diffRows(files(), {
      view: DiffView.Split,
      hideWhitespace: false,
      threads: [thread({})],
      annotations: [annotation(4)],
    })

    expect(rows.slice(2, 8).map(text)).toEqual([
      'pair 1 const a = 1 | 1 const a = 1',
      'pair 2 const b = 2 | 2 const b = 3',
      'thread T1 at 2',
      'pair - | 3 const c = 4',
      'pair 3 const d = 5 | 4 const d = 5',
      'annotation src/a.ts:4',
    ])
  })

  it('puts an outdated thread, and a mark on a line that the patch does not show, under the file', () => {
    const rows = diffRows(files(), {
      view: DiffView.Unified,
      hideWhitespace: false,
      threads: [thread({ id: 'T3', line: null, outdated: true, originalLine: 9 })],
      annotations: [annotation(40)],
    })

    expect(rows.slice(0, 4).map(text)).toEqual([
      'file src/a.ts +2 -1 marks 1 open thread, 1 annotation',
      'thread T3 at none',
      'annotation src/a.ts:40',
      'hunk @@ -1,4 +1,5 @@',
    ])
  })

  it('gives each row its own id when two jobs give the same annotation', () => {
    const annotations = [annotation(2), annotation(2), annotation(40), annotation(40)]
    const rows = diffRows(files(), { view: DiffView.Unified, hideWhitespace: false, annotations })
    const ids = rows.map(row => row.id)

    expect(rows.filter(row => row.kind === 'annotation')).toHaveLength(4)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('puts a thread of each side on a line of context one time, before the marks of the head', () => {
    const rows = diffRows(files(), {
      view: DiffView.Split,
      hideWhitespace: false,
      threads: [
        thread({ id: 'R', side: 'RIGHT', line: 4 }),
        thread({ id: 'L', side: 'LEFT', line: 3 }),
      ],
    })

    expect(rows.slice(-5).map(text)).toEqual([
      'pair 3 const d = 5 | 4 const d = 5',
      'thread L at 3',
      'thread R at 4',
      'file big.json +2 -1 marks ',
      'nopatch https://github.com/o/r/blob/abc/big.json',
    ])
  })

  it('puts the marks of no line under the name of the file, before the note of no patch', () => {
    const rows = diffRows(files(), {
      view: DiffView.Unified,
      hideWhitespace: false,
      threads: [thread({ id: 'B', path: 'big.json' }), thread({ id: 'N', path: 'none.ts' })],
    })

    expect(rows.slice(-3).map(text)).toEqual([
      'file big.json +2 -1 marks 1 open thread',
      'thread B at none',
      'nopatch https://github.com/o/r/blob/abc/big.json',
    ])
  })

  it('counts only the open threads in the marks of a file', () => {
    const rows = diffRows(files(), {
      view: DiffView.Unified,
      hideWhitespace: false,
      threads: [thread({}), thread({ id: 'T4', resolved: true })],
    })

    expect(text(rows[0]!)).toBe('file src/a.ts +2 -1 marks 1 open thread')
    expect(rows.filter(row => row.kind === 'thread')).toHaveLength(2)
  })

  it('Hide whitespace makes a change of white space only a line of context', () => {
    const patch = ['@@ -1,2 +1,2 @@', '-if (a){', '+if (a) {', ' b()'].join('\n')
    const rows = diffRows(diffFiles([entry('x.ts', patch)]), {
      view: DiffView.Unified,
      hideWhitespace: true,
    })

    expect(rows.slice(1).map(text)).toEqual([
      'hunk @@ -1,2 +1,2 @@',
      'context 1 1 if (a) {',
      'context 2 2 b()',
    ])
  })
})

describe('inTreeOrder', () => {
  it('gives the files in the order of the file tree: the folders first', () => {
    const ordered = inTreeOrder(
      diffFiles([entry('README.md', PATCH), entry('src/b.ts', PATCH), entry('src/a/c.ts', PATCH)]),
    )

    expect(ordered.map(file => file.path)).toEqual(['src/a/c.ts', 'src/b.ts', 'README.md'])
  })
})

describe('fileStarts', () => {
  it('gives the index of the row of each file', () => {
    expect(
      fileStarts(diffRows(files(), { view: DiffView.Unified, hideWhitespace: false })),
    ).toEqual([0, 7])
  })
})

describe('the range menu (FR-12)', () => {
  const frame = fromPrNode(prNode(226), 'joegaudet')

  it('offers all the changes, then each commit, oldest first', () => {
    expect(rangeOptions(frame)).toEqual([
      { value: 'all', text: 'All changes (7 files)' },
      { value: 'c1aaaaa', text: 'c1aaaaa Port the virtualizer tests' },
      { value: 'c2aaaaa', text: 'c2aaaaa Port the measure tests' },
      { value: 'c3bbbbb', text: 'c3bbbbb Fix the scroll offset test' },
      { value: 'c4bbbbb', text: 'c4bbbbb Port the range extractor tests' },
    ])
  })

  it('finds the commit of a range, and all the changes for no range or an unknown one', () => {
    expect(rangeCommit(frame, 'c3bbbbb')?.headline).toBe('Fix the scroll offset test')
    expect(rangeCommit(frame, null)).toBeNull()
    expect(rangeCommit(frame, 'all')).toBeNull()
    expect(rangeCommit(frame, 'fffffff')).toBeNull()
  })
})

describe('the place in the diff (FR-25)', () => {
  const rows = diffRows(files(), { view: DiffView.Unified, hideWhitespace: false })
  const split = diffRows(files(), { view: DiffView.Split, hideWhitespace: false })

  it('gives the file and the line of the head of a row, or of the base for a removed line', () => {
    expect(placeOf(rows, 0)).toEqual({ path: 'src/a.ts', line: null })
    expect(placeOf(rows, 1)).toEqual({ path: 'src/a.ts', line: null })
    expect(placeOf(rows, 2)).toEqual({ path: 'src/a.ts', line: { side: 'RIGHT', number: 1 } })
    expect(placeOf(rows, 3)).toEqual({ path: 'src/a.ts', line: { side: 'LEFT', number: 2 } })
    expect(placeOf(rows, 5)).toEqual({ path: 'src/a.ts', line: { side: 'RIGHT', number: 3 } })
    expect(placeOf(rows, 8)).toEqual({ path: 'big.json', line: null })
    expect(placeOf(split, 3)).toEqual({ path: 'src/a.ts', line: { side: 'RIGHT', number: 2 } })
    expect(placeOf(rows, 99)).toBeNull()
    const marked = diffRows(files(), {
      view: DiffView.Unified,
      hideWhitespace: false,
      threads: [thread({ id: 'T2', side: 'LEFT', line: 2 })],
    })
    expect(placeOf(marked, 4)).toEqual({ path: 'src/a.ts', line: { side: 'LEFT', number: 2 } })
  })

  it('finds the row of a place, in each view', () => {
    const right = (number: number) => ({ side: 'RIGHT' as const, number })
    expect(rowOfPlace(rows, { path: 'src/a.ts', line: right(3) })).toBe(5)
    expect(rowOfPlace(rows, { path: 'src/a.ts', line: { side: 'LEFT', number: 2 } })).toBe(3)
    expect(rowOfPlace(split, { path: 'src/a.ts', line: right(3) })).toBe(4)
    expect(rowOfPlace(rows, { path: 'big.json', line: null })).toBe(7)
    // A line that the diff does not show gives the row of the file.
    expect(rowOfPlace(rows, { path: 'src/a.ts', line: right(40) })).toBe(0)
    expect(rowOfPlace(rows, { path: 'gone.ts', line: null })).toBeNull()
  })

  it('writes a line of the head as its number, and a line of the base with L', () => {
    expect(lineParam({ side: 'RIGHT', number: 44 })).toBe('44')
    expect(lineParam({ side: 'LEFT', number: 12 })).toBe('L12')
    expect(lineParam(null)).toBeNull()
    expect(parseLine('44')).toEqual({ side: 'RIGHT', number: 44 })
    expect(parseLine('L12')).toEqual({ side: 'LEFT', number: 12 })
    expect(parseLine('x')).toBeNull()
    expect(parseLine('0')).toBeNull()
    expect(parseLine(null)).toBeNull()
  })
})

describe('the views of the rows on the screen (NFR-5)', () => {
  const rows = diffRows(files(), { view: DiffView.Unified, hideWhitespace: false })
  const item = (index: number, start: number) => ({ index, key: rows[index]!.id, start })
  const style = (start: number) => `y ${start}`

  it('gives a view for each item, with its row and its style', () => {
    const views = rowViews(rows, [item(0, 0), item(1, 30)], new Map(), style)

    expect([...views.values()]).toEqual([
      { id: '0:file', index: 0, row: rows[0], start: 0, style: 'y 0' },
      { id: '0:0', index: 1, row: rows[1], start: 30, style: 'y 30' },
    ])
  })

  it('keeps the view of a row that has the same place, so a scroll draws only the new rows', () => {
    const first = rowViews(rows, [item(0, 0), item(1, 30), item(2, 52)], new Map(), style)
    const next = rowViews(rows, [item(1, 30), item(2, 60), item(3, 82)], first, style)

    expect(next.get('0:0')).toBe(first.get('0:0'))
    expect(next.get('0:1')).not.toBe(first.get('0:1'))
    expect(next.get('0:1')?.style).toBe('y 60')
    expect([...next.keys()]).toEqual(['0:0', '0:1', '0:2'])
  })

  it('RowViewCache keeps the views between two renders', () => {
    const cache = new RowViewCache(style)
    const first = cache.views(rows, [item(0, 0), item(1, 30)])
    const next = cache.views(rows, [item(1, 30), item(2, 52)])

    expect(next[0]).toBe(first[1])
    expect(next.map(view => view.id)).toEqual(['0:0', '0:1'])
  })

  it('skips an item with the key of an old list of rows', () => {
    const views = rowViews(
      rows,
      [{ index: 0, key: 'old', start: 0 }, item(1, 30)],
      new Map(),
      style,
    )

    expect([...views.keys()]).toEqual(['0:0'])
  })
})
