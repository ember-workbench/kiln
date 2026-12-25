// The diff of Files changed (FR-12): the lines of a patch of GitHub, the rows of the Split view,
// Hide whitespace, and the file tree.
import type { DiffEntry } from '@kiln/github'

export interface DiffLine {
  kind: 'hunk' | 'context' | 'add' | 'del' | 'note'
  /** The line number in the base, or null. */
  old: number | null
  /** The line number in the head, or null. */
  new: number | null
  text: string
}

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/

/** The lines of a unified patch, with the number of each line in the base and in the head. */
export function parsePatch(patch: string): DiffLine[] {
  const out: DiffLine[] = []
  let old = 0
  let head = 0
  const lines = patch.split('\n')
  if (lines.at(-1) === '') lines.pop()
  for (const line of lines) {
    const hunk = HUNK.exec(line)
    if (hunk) {
      old = Number(hunk[1])
      head = Number(hunk[2])
      out.push({ kind: 'hunk', old: null, new: null, text: line })
    } else if (line.startsWith('+')) {
      out.push({ kind: 'add', old: null, new: head++, text: line.slice(1) })
    } else if (line.startsWith('-')) {
      out.push({ kind: 'del', old: old++, new: null, text: line.slice(1) })
    } else if (line.startsWith('\\')) {
      out.push({ kind: 'note', old: null, new: null, text: line.slice(2) })
    } else {
      out.push({ kind: 'context', old: old++, new: head++, text: line.slice(1) })
    }
  }
  return out
}

export interface SplitSide {
  kind: 'context' | 'add' | 'del'
  num: number
  text: string
}

export type SplitRow =
  | { kind: 'hunk' | 'note'; text: string }
  | { kind: 'pair'; left: SplitSide | null; right: SplitSide | null }

/** The rows of the Split view: the base on the left, the head on the right (FR-12). */
export function splitRows(lines: DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = []
  let dels: DiffLine[] = []
  let adds: DiffLine[] = []
  const flush = () => {
    for (let i = 0; i < Math.max(dels.length, adds.length); i++) {
      const left = dels[i]
      const right = adds[i]
      rows.push({
        kind: 'pair',
        left: left ? { kind: 'del', num: left.old!, text: left.text } : null,
        right: right ? { kind: 'add', num: right.new!, text: right.text } : null,
      })
    }
    dels = []
    adds = []
  }
  for (const line of lines) {
    if (line.kind === 'del') {
      if (adds.length > 0) flush()
      dels.push(line)
    } else if (line.kind === 'add') adds.push(line)
    else {
      flush()
      if (line.kind === 'context')
        rows.push({
          kind: 'pair',
          left: { kind: 'context', num: line.old!, text: line.text },
          right: { kind: 'context', num: line.new!, text: line.text },
        })
      else rows.push({ kind: line.kind, text: line.text })
    }
  }
  flush()
  return rows
}

const bare = (text: string) => text.replace(/\s+/g, '')

/** The table of the longest common subsequence of two lists, from the end. */
function subsequenceTable(a: string[], b: string[]): number[][] {
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i]![j] =
        a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!)
  return table
}

/** Adds the lines of one block of changes to `out`, with a line of context for each pair. */
function addBlock(block: DiffLine[], out: DiffLine[]): void {
  const dels = block.filter(line => line.kind === 'del')
  const adds = block.filter(line => line.kind === 'add')
  const a = dels.map(line => bare(line.text))
  const b = adds.map(line => bare(line.text))
  const table = subsequenceTable(a, b)
  let i = 0
  let j = 0
  const pendingDels: DiffLine[] = []
  const pendingAdds: DiffLine[] = []
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push(...pendingDels.splice(0), ...pendingAdds.splice(0))
      out.push({ kind: 'context', old: dels[i]!.old, new: adds[j]!.new, text: adds[j]!.text })
      i++
      j++
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) pendingDels.push(dels[i++]!)
    else pendingAdds.push(adds[j++]!)
  }
  out.push(...pendingDels, ...dels.slice(i), ...pendingAdds, ...adds.slice(j))
}

/**
 * Hide whitespace: in each block of changed lines, a removed line and an added line that are the
 * same with no white space become one line of context, with the text of the head. GitHub gives
 * no patch with no white space in its API, so Kiln compares the lines of the patch. The pairs
 * come from the longest common subsequence of the block, so a real change stays.
 */
export function hideWhitespace(lines: DiffLine[]): DiffLine[] {
  const out: DiffLine[] = []
  let block: DiffLine[] = []
  const flush = () => {
    addBlock(block, out)
    block = []
  }
  for (const line of lines) {
    if (line.kind === 'add' || line.kind === 'del') block.push(line)
    else {
      flush()
      out.push(line)
    }
  }
  flush()
  return out
}

export interface DiffFile {
  path: string
  previousPath: string | null
  status: DiffEntry['status']
  additions: number
  deletions: number
  lines: DiffLine[]
  /** True when GitHub sends no patch, for example for a file that is too large (FR-12). */
  noPatch: boolean
  /** The file at the head, on GitHub. */
  url: string
}

/** The files of a pull request, a commit or a compare, as the diff shows them. */
export function diffFiles(entries: DiffEntry[]): DiffFile[] {
  return entries.map(entry => ({
    path: entry.filename,
    previousPath: entry.previous_filename ?? null,
    status: entry.status,
    additions: entry.additions,
    deletions: entry.deletions,
    lines: entry.patch === undefined ? [] : parsePatch(entry.patch),
    noPatch:
      entry.patch === undefined &&
      !(entry.status === 'renamed' && entry.additions + entry.deletions === 0),
    url: entry.blob_url,
  }))
}

export type TreeNode =
  | { kind: 'folder'; name: string; path: string; children: TreeNode[] }
  | { kind: 'file'; name: string; path: string }

interface Folder {
  folders: Map<string, Folder>
  files: string[]
}

/** The file tree: folders first, then files, and a folder with one folder only joins it. */
export function fileTree(paths: string[]): TreeNode[] {
  const root: Folder = { folders: new Map(), files: [] }
  for (const path of paths) {
    const parts = path.split('/')
    let folder = root
    for (const part of parts.slice(0, -1)) {
      let next = folder.folders.get(part)
      if (next === undefined) folder.folders.set(part, (next = { folders: new Map(), files: [] }))
      folder = next
    }
    folder.files.push(parts.at(-1)!)
  }
  const build = (folder: Folder, prefix: string): TreeNode[] => [
    ...[...folder.folders]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, child]): TreeNode => {
        let label = name
        let node = child
        while (node.files.length === 0 && node.folders.size === 1) {
          const [[nextName, next]] = [...node.folders] as [[string, Folder]]
          label = `${label}/${nextName}`
          node = next
        }
        const path = `${prefix}${label}`
        return { kind: 'folder', name: label, path, children: build(node, `${path}/`) }
      }),
    ...[...folder.files]
      .sort((a, b) => a.localeCompare(b))
      .map((name): TreeNode => ({ kind: 'file', name, path: `${prefix}${name}` })),
  ]
  return build(root, '')
}
