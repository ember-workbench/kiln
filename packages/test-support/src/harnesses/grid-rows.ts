import type { HarnessHost } from '@harnessed-ts/core'
import { GridHarness } from '@ember-lattice/test-support'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The text of each body row of the Lattice grid with this label, inside the host: the text of its
 * cells, with a space between them. An empty list when the host shows no such grid. It throws when
 * a row or a cell is not rendered, so a virtualized grid cannot drop rows with no error.
 */
export async function gridRows(host: HarnessHost, label: string): Promise<string[]> {
  const grid = GridHarness.named(host._env, label, host._scope)
  if (await grid.isAbsent()) return []
  const columns = await grid.columnLabels()
  const rows: string[] = []
  for (let row = 0; row < (await grid.rowCount()); row++) {
    const cells: string[] = []
    for (const column of columns) {
      const text = await grid.cellText(row, column)
      if (text === null) throw new Error(`The grid "${label}" does not render row ${row}`)
      cells.push(text)
    }
    rows.push(flat(cells.join(' ')))
  }
  return rows
}
