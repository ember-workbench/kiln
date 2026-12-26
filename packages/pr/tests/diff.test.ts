import { describe, expect, it } from 'vitest'
import { files226, patchOf } from '@kiln/host'
import { diffFiles, fileTree, hideWhitespace, parsePatch, splitRows } from '@kiln/pr'

const PATCH = [
  '@@ -1,4 +1,5 @@ export class Virtualizer {',
  ' const a = 1',
  '-const b = 2',
  '+const b = 3',
  '+const c = 4',
  ' const d = 5',
  '\\ No newline at end of file',
].join('\n')

describe('parsePatch (FR-12)', () => {
  it('gives each line with its old and its new number', () => {
    expect(parsePatch(PATCH)).toEqual([
      { kind: 'hunk', old: null, new: null, text: '@@ -1,4 +1,5 @@ export class Virtualizer {' },
      { kind: 'context', old: 1, new: 1, text: 'const a = 1' },
      { kind: 'del', old: 2, new: null, text: 'const b = 2' },
      { kind: 'add', old: null, new: 2, text: 'const b = 3' },
      { kind: 'add', old: null, new: 3, text: 'const c = 4' },
      { kind: 'context', old: 3, new: 4, text: 'const d = 5' },
      { kind: 'note', old: null, new: null, text: 'No newline at end of file' },
    ])
  })
})

describe('splitRows', () => {
  it('puts the base on the left and the head on the right, a removed line next to an added one', () => {
    const rows = splitRows(parsePatch(PATCH))

    expect(
      rows.map(row =>
        row.kind === 'pair' ? [row.left?.text ?? null, row.right?.text ?? null] : row.text,
      ),
    ).toEqual([
      '@@ -1,4 +1,5 @@ export class Virtualizer {',
      ['const a = 1', 'const a = 1'],
      ['const b = 2', 'const b = 3'],
      [null, 'const c = 4'],
      ['const d = 5', 'const d = 5'],
      'No newline at end of file',
    ])
  })
})

describe('hideWhitespace', () => {
  it('shows a line that changed only in its spaces as context', () => {
    const lines = parsePatch(
      ['@@ -1,3 +1,3 @@', '-if (a) {', '-  b()', '+if (a)  {', '+    b()', ' }'].join('\n'),
    )

    expect(hideWhitespace(lines).map(line => [line.kind, line.text])).toEqual([
      ['hunk', '@@ -1,3 +1,3 @@'],
      ['context', 'if (a)  {'],
      ['context', '    b()'],
      ['context', '}'],
    ])
  })

  it('keeps a real change between two whitespace changes', () => {
    const lines = parsePatch(['@@ -1,2 +1,3 @@', '-a', '-b', '+ a', '+c', '+b '].join('\n'))

    expect(hideWhitespace(lines).map(line => [line.kind, line.text])).toEqual([
      ['hunk', '@@ -1,2 +1,3 @@'],
      ['context', ' a'],
      ['add', 'c'],
      ['context', 'b '],
    ])
  })
})

describe('the pairs of a block of changes', () => {
  const kinds = (text: string[]) =>
    hideWhitespace(parsePatch(['@@ -1,9 +1,9 @@', ...text].join('\n')))
      .slice(1)
      .map(line => `${line.kind} ${line.old ?? '.'} ${line.new ?? '.'} ${line.text}`)

  it('gives the removed lines before the added lines between two pairs', () => {
    expect(kinds(['-a', '-x', '-y', '-b', '+ a', '+1', '+2', '+ b'])).toEqual([
      'context 1 1  a',
      'del 2 . x',
      'del 3 . y',
      'add . 2 1',
      'add . 3 2',
      'context 4 4  b',
    ])
  })

  it('keeps the lines after the last pair, on each side', () => {
    expect(kinds(['-a', '-x', '-y', '+ a'])).toEqual(['context 1 1  a', 'del 2 . x', 'del 3 . y'])
    expect(kinds(['-a', '+ a', '+1', '+2'])).toEqual(['context 1 1  a', 'add . 2 1', 'add . 3 2'])
  })

  it('starts the longest list of pairs, not the first pair', () => {
    expect(kinds(['-a', '-b', '-c', '+c ', '+a ', '+b '])).toEqual([
      'add . 1 c ',
      'context 1 2 a ',
      'context 2 3 b ',
      'del 3 . c',
    ])
    expect(kinds(['-c', '-a', '-b', '+a ', '+b ', '+c '])).toEqual([
      'del 1 . c',
      'context 2 1 a ',
      'context 3 2 b ',
      'add . 3 c ',
    ])
  })
})

describe('diffFiles', () => {
  it('gives each file with its counts, its lines, and a note for a file with no patch', () => {
    const files = diffFiles(files226())

    expect(files).toHaveLength(7)
    expect(files.map(file => file.additions + file.deletions).reduce((a, b) => a + b)).toBe(640)
    const rows = files.find(file => file.path === 'packages/virtual/tests/fixtures/rows.json')!
    expect(rows.lines).toEqual([])
    expect(rows.noPatch).toBe(true)
    expect(rows.url).toBe(
      'https://github.com/joegaudet/ember-lattice/blob/c4bbbbb000000000000000000000000000000000/packages/virtual/tests/fixtures/rows.json',
    )
    const tests = files.find(file => file.path.endsWith('virtualizer.test.ts'))!
    expect(tests.lines.filter(line => line.kind === 'add')).toHaveLength(420)
  })

  it('reads a patch of the fixtures with the same counts as its file', () => {
    const lines = parsePatch(patchOf('packages/virtual/src/virtualizer.ts', 40, 12))

    expect(lines.filter(line => line.kind === 'add')).toHaveLength(40)
    expect(lines.filter(line => line.kind === 'del')).toHaveLength(12)
  })
})

describe('fileTree', () => {
  it('gives the folders and the files, and joins a folder that has one folder only', () => {
    const tree = fileTree(files226().map(file => file.filename))

    expect(tree).toEqual([
      {
        kind: 'folder',
        name: 'packages/virtual',
        path: 'packages/virtual',
        children: [
          {
            kind: 'folder',
            name: 'src',
            path: 'packages/virtual/src',
            children: [
              { kind: 'file', name: 'index.ts', path: 'packages/virtual/src/index.ts' },
              { kind: 'file', name: 'virtualizer.ts', path: 'packages/virtual/src/virtualizer.ts' },
            ],
          },
          {
            kind: 'folder',
            name: 'tests',
            path: 'packages/virtual/tests',
            children: [
              {
                kind: 'folder',
                name: 'fixtures',
                path: 'packages/virtual/tests/fixtures',
                children: [
                  {
                    kind: 'file',
                    name: 'rows.json',
                    path: 'packages/virtual/tests/fixtures/rows.json',
                  },
                ],
              },
              {
                kind: 'file',
                name: 'measure.test.ts',
                path: 'packages/virtual/tests/measure.test.ts',
              },
              {
                kind: 'file',
                name: 'virtualizer.test.ts',
                path: 'packages/virtual/tests/virtualizer.test.ts',
              },
            ],
          },
          { kind: 'file', name: 'package.json', path: 'packages/virtual/package.json' },
        ],
      },
      { kind: 'file', name: 'PORT_MAP.md', path: 'PORT_MAP.md' },
    ])
  })
})
