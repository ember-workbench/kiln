import { ChildHarness, ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** One file of the file tree of Files changed (FR-12). */
@Harness({ host: testId('kiln-tree-file') })
export class TreeFileHarness extends ComponentHarness {
  async path(): Promise<string> {
    return (await this.self.attribute('data-path')) ?? ''
  }

  /** The counts of the file, for example "+12 −2". */
  async counts(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-tree-counts')).text())
  }

  /** The marks of the file, for example "1 open thread", or "" for none. */
  async marks(): Promise<string> {
    const marks = this.elementBy(testId('kiln-tree-marks'))
    return (await marks.count()) === 0 ? '' : flat(await marks.text())
  }

  /** True for the file at the top of the diff. */
  async isCurrent(): Promise<boolean> {
    return (await this.self.attribute('aria-current')) === 'true'
  }

  async open(): Promise<void> {
    await this.self.click()
  }
}

/** One row of the diff that the page draws: the virtual scroll draws only the rows on the screen. */
@Harness({ host: testId('kiln-diff-row') })
export class DiffRowHarness extends ComponentHarness {
  /** `file`, `nopatch`, `hunk`, `note`, `line`, `pair`, `thread` or `annotation`. */
  async kind(): Promise<string> {
    return (await this.self.attribute('data-kind')) ?? ''
  }

  async path(): Promise<string> {
    return (await this.self.attribute('data-path')) ?? ''
  }

  /** The text of the row, for example "4 + expect(rows(2001)).toBe(64032)". */
  async text(): Promise<string> {
    return flat(await this.self.text())
  }

  /** True for the thread or the annotation that n and p went to. */
  async isCurrent(): Promise<boolean> {
    return (await this.self.attribute('data-current')) === 'true'
  }
}

/**
 * Files changed of the PR frame (FR-12): the range menu, Unified and Split, Hide whitespace, the
 * file tree and the diff. The keys j and k go to the next and the last file, n and p to the next
 * and the last thread or annotation.
 */
@Harness({ host: testId('kiln-files') })
export class FilesHarness extends ComponentHarness {
  @ChildHarness(TreeFileHarness) accessor treeFiles!: TreeFileHarness
  @ChildHarness(DiffRowHarness) accessor rows!: DiffRowHarness

  /** Each file of the tree, in the order of the tree, with its counts. */
  async tree(): Promise<string[]> {
    return this.treeFiles.map(async file => `${await file.path()} ${await file.counts()}`)
  }

  /** The marks of the file of the tree with this path. */
  async marksOf(path: string): Promise<string> {
    return (await this.#file(path)).marks()
  }

  /** The path of the file at the top of the diff, as the tree marks it. */
  async current(): Promise<string> {
    const [file] = await this.treeFiles.filter(entry => entry.isCurrent())
    return file === undefined ? '' : file.path()
  }

  /** Shows the file of the tree with this path at the top of the diff. */
  async open(path: string): Promise<void> {
    await (await this.#file(path)).open()
  }

  /** The text when the range changes no file, or an empty text. */
  async empty(): Promise<string> {
    const empty = this.elementBy(testId('kiln-files-empty'))
    return (await empty.count()) === 0 ? '' : flat(await empty.text())
  }

  async #file(path: string): Promise<TreeFileHarness> {
    const [file] = await this.treeFiles.filter(async entry => (await entry.path()) === path)
    if (file === undefined) throw new Error(`The file tree has no ${path}`)
    return file
  }

  /** True when the file list is a menu over the diff (the phone), false when it is next to it. */
  async treeIsMenu(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-files-menu')).count()) > 0
  }

  /**
   * The path and the text of the row of the diff that has the focus, or null. The harnessed Query
   * API has no focus read, so this reads the page: it works only with an in-page driver.
   */
  async focusedRow(): Promise<[string, string] | null> {
    const row = globalThis.document?.activeElement?.closest<HTMLElement>(
      '[data-test-kiln-diff-row]',
    )
    if (!row) return null
    return [row.dataset['path'] ?? '', flat(row.textContent ?? '')]
  }

  /** True when the row that has the focus is in the box of the diff, all of it. */
  async focusedInView(): Promise<boolean> {
    const row = globalThis.document?.activeElement?.closest<HTMLElement>(
      '[data-test-kiln-diff-row]',
    )
    const box = row?.closest<HTMLElement>('[data-test-kiln-diff]')
    if (!row || !box) return false
    const inner = row.getBoundingClientRect()
    const outer = box.getBoundingClientRect()
    return inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1
  }

  /** The text of the option of the range menu that is selected. */
  async range(): Promise<string> {
    const value = await this.elementBy(role('combobox', { name: 'Changes' })).inputValue()
    const [option] = await this.elementBy(role('option')).filter(
      async entry => (await entry.attribute('value')) === value,
    )
    return option === undefined ? '' : flat(await option.text())
  }

  /** The texts of the options of the range menu. */
  async ranges(): Promise<string[]> {
    return (await this.elementBy(role('option')).texts()).map(flat)
  }

  /** Selects the option of the range menu with this value: `all`, or the short ID of a commit. */
  async selectRange(value: string): Promise<void> {
    await this.elementBy(role('combobox', { name: 'Changes' })).selectOption(value)
  }

  /** The views that the switch offers: Unified and Split, or none on a narrow screen. */
  async views(): Promise<string[]> {
    return (await this.elementBy(role('radio')).texts()).map(flat)
  }

  /** The view that the switch shows as selected. */
  async view(): Promise<string> {
    const [radio] = await this.elementBy(role('radio')).filter(
      async entry => (await entry.attribute('aria-checked')) === 'true',
    )
    return radio === undefined ? '' : flat(await radio.text())
  }

  async selectView(name: 'Unified' | 'Split'): Promise<void> {
    await this.elementBy(role('radio', { name })).click()
  }

  async toggleWhitespace(): Promise<void> {
    await this.elementBy(role('button', { name: 'Hide whitespace' })).click()
  }

  async hidesWhitespace(): Promise<boolean> {
    const pressed = await this.elementBy(role('button', { name: 'Hide whitespace' })).attribute(
      'aria-pressed',
    )
    return pressed === 'true'
  }

  /** Presses a key in the diff: j, k, n or p. */
  async press(key: string): Promise<void> {
    await this.elementBy(testId('kiln-diff')).press(key)
  }

  /** The number of rows of the diff. The page draws only some of them. */
  async total(): Promise<number> {
    return Number(await this.elementBy(testId('kiln-diff')).attribute('data-rows'))
  }

  /** The number of rows that the page draws now. */
  async drawn(): Promise<number> {
    return this.rows.count()
  }

  /** The texts of the rows that the page draws, of the file with this path. */
  async rowsOf(path: string): Promise<string[]> {
    const rows = await this.rows.filter(async row => (await row.path()) === path)
    return Promise.all(rows.map(row => row.text()))
  }

  /** The kind of each row that the page draws, for example `file`, `line` or `pair`. */
  async drawnKinds(): Promise<string[]> {
    return this.rows.map(row => row.kind())
  }

  /** The texts of the threads that the page draws, in the order of the diff. */
  async threads(): Promise<string[]> {
    const rows = await this.rows.filter(async row => (await row.kind()) === 'thread')
    return Promise.all(rows.map(row => row.text()))
  }

  /** The paths of the files whose name row the page draws. */
  async drawnFiles(): Promise<string[]> {
    const rows = await this.rows.filter(async row => (await row.kind()) === 'file')
    return Promise.all(rows.map(row => row.path()))
  }

  /** The thread or the annotation that n and p went to, and the row above it. */
  async currentMark(): Promise<[string, string] | null> {
    const rows = await this.rows.all()
    for (const [index, row] of rows.entries()) {
      if (!(await row.isCurrent())) continue
      return [await row.text(), index === 0 ? '' : await rows[index - 1]!.text()]
    }
    return null
  }

  /** The address of the first link with this name in the tab, or null. */
  async linkOf(name: string): Promise<string | null> {
    const link = this.elementBy(role('link', { name }))
    return (await link.count()) === 0 ? null : link.first().attribute('href')
  }
}
