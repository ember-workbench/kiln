import Component from '@glimmer/component'
import { cached, tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { isDestroying, isDestroyed } from '@ember/destroyable'
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import type { TOC } from '@ember/component/template-only'
import { modifier } from 'ember-modifier'
import {
  Button,
  Collapsible,
  Empty,
  NativeSelect,
  Skeleton,
  Toggle,
  ToggleGroup,
} from '@ember-joinery/ember'
import {
  DiffView as View,
  annotationsOf,
  diffRows,
  fileStarts,
  fileTree,
  inTreeOrder,
  marksText,
  placeOf,
  rangeCommit,
  rangeOptions,
  rowOfPlace,
  type DiffFile,
  type DiffRow,
  type FrameCommit,
  type Place,
  type PrFrame,
  type TreeNode,
} from '@kiln/pr'
import type HostService from 'kiln/services/host'
import type PreferencesService from 'kiln/services/preferences'
import type PrFrameService from 'kiln/services/pr-frame'
import { FrameLayout } from 'kiln/enums'
import { isHostKey } from 'kiln/kiln-host'
import { DiffScroll } from './diff-scroll.ts'
import DiffView from './diff-view.gts'

/** The counts and the marks of a file, for the tree. */
interface FileFacts {
  counts: string
  marks: string
}

interface TreeArgs {
  nodes: TreeNode[]
  facts: Map<string, FileFacts>
  current: string | null
  onOpen: (path: string) => void
}

const isFile = (node: TreeNode) => node.kind === 'file'
const childrenOf = (node: TreeNode) => (node.kind === 'folder' ? node.children : [])
const countsOf = (facts: Map<string, FileFacts>, path: string) => facts.get(path)?.counts ?? ''
const marksOf = (facts: Map<string, FileFacts>, path: string) => facts.get(path)?.marks ?? ''
const isCurrent = (current: string | null, path: string) => (current === path ? 'true' : undefined)

/**
 * The file tree: folders and files as nested lists. A file is a button that shows it at the top
 * of the diff. A Lattice tree is a grid of rows; the file tree is a short list of buttons.
 */
const FileTree: TOC<{ Args: TreeArgs }> = <template>
  <ul class='kiln-file-tree'>
    {{#each @nodes key='path' as |node|}}
      <li>
        {{#if (isFile node)}}
          <button
            type='button'
            class='kiln-tree-file'
            title={{node.path}}
            data-path={{node.path}}
            aria-current={{isCurrent @current node.path}}
            data-test-kiln-tree-file
            {{on 'click' (fn @onOpen node.path)}}
          >
            <span class='kiln-tree-name'>{{node.name}}</span>
            <span class='kiln-counts' data-test-kiln-tree-counts>{{countsOf
                @facts
                node.path
              }}</span>
            {{#if (marksOf @facts node.path)}}
              <span class='kiln-tree-marks' data-test-kiln-tree-marks>{{marksOf
                  @facts
                  node.path
                }}</span>
            {{/if}}
          </button>
        {{else}}
          <span class='kiln-tree-folder'>{{node.name}}/</span>
          <FileTree
            @nodes={{childrenOf node}}
            @facts={{@facts}}
            @current={{@current}}
            @onOpen={{@onOpen}}
          />
        {{/if}}
      </li>
    {{/each}}
  </ul>
</template>

/** The file tree next to the diff, or in a menu on a phone (FR-25). */
const FilesNav: TOC<{ Args: TreeArgs & { beside: boolean; count: number } }> = <template>
  {{#if @beside}}
    <nav class='kiln-files-tree' aria-label='Files'>
      <FileTree @nodes={{@nodes}} @facts={{@facts}} @current={{@current}} @onOpen={{@onOpen}} />
    </nav>
  {{else}}
    <Collapsible class='kiln-files-tree' as |c|>
      <c.Trigger class='kiln-files-tree-toggle' data-test-kiln-files-menu>Files ({{@count}})</c.Trigger>
      <c.Content>
        <nav aria-label='Files'>
          <FileTree @nodes={{@nodes}} @facts={{@facts}} @current={{@current}} @onOpen={{@onOpen}} />
        </nav>
      </c.Content>
    </Collapsible>
  {{/if}}
</template>

const ViewPicker: TOC<{ Args: { view: View; onPick: (value: string | string[]) => void } }> =
  <template>
    <div class='kiln-files-view'>
      <span id='kiln-diff-view-label' class='kiln-muted'>View</span>
      <ToggleGroup
        @type='single'
        @value={{@view.value}}
        @onValueChange={{@onPick}}
        @variant='outline'
        @size='sm'
        aria-labelledby='kiln-diff-view-label'
        as |g|
      >
        {{#each View.values as |view|}}
          <g.Item @value={{view.value}}>{{view.label}}</g.Item>
        {{/each}}
      </ToggleGroup>
    </div>
  </template>

/** The keys of Files changed. A key in a field, or with Ctrl, Alt or Meta, is not one of them. */
const KEYS = new Set(['j', 'k', 'n', 'p'])
const isField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

const filesText = (count: number) => `${count} ${count === 1 ? 'file' : 'files'}`

interface FilesSignature {
  Args: {
    frame: PrFrame
    /** The range of the route: the short ID of a commit, or null for all the changes. */
    range: string | null
    layout: FrameLayout
    onRange: (range: string) => void
    /** The place of the route: a file and a line, or null for the top (FR-25). */
    place: Place | null
    /** The place after a key, a click in the tree or a scroll: the route holds it. */
    onPlace: (place: Place) => void
  }
}

/**
 * Files changed (FR-12): the range menu, Unified and Split, Hide whitespace, the file tree and
 * the diff. Split shows only on a screen of 1,024 CSS px or more, and the choice stays for the
 * next pull request. The threads and the annotations of the checks show on their lines in the
 * diff of all the changes. The keys j and k go to the next and the last file, n and p to the next
 * and the last thread or annotation. The route holds the place: a load shows it, and a fold or an
 * unfold keeps it, in view and with the focus (FR-25).
 */
export default class Files extends Component<FilesSignature> {
  @service('pr-frame') declare prFrame: PrFrameService
  @service declare preferences: PreferencesService
  @service declare host: HostService

  /** The row of the thread or the annotation that n and p went to. */
  @tracked mark: number | null = null
  /** The row of the place after a load or a fold: it gets the focus (FR-25). */
  @tracked focusRow: number | null = null
  /** Each load or fold that gives the focus to the row of the place. */
  @tracked focusCount = 0
  #focusPending = false
  /** The place that a fold keeps: of the route, of the last key, or of the end of a scroll. */
  #place: Place | null = null

  get commit(): FrameCommit | null {
    return rangeCommit(this.args.frame, this.args.range)
  }

  /** The key of the list of rows: a new pull request or range starts at the top. */
  get listKey(): string {
    const { frame } = this.args
    return `${frame.pr.repo}#${frame.pr.number}@${frame.headOid}:${this.commit?.oid ?? 'all'}`
  }

  /** One virtual scroll for each list: a new pull request or range starts at the top. */
  @cached get scroll(): DiffScroll {
    void this.listKey
    return new DiffScroll(this.#scrolled)
  }

  /** The end of a scroll of the user: the row at the top is the place. */
  #scrolled = (top: number): void => {
    if (isDestroying(this) || isDestroyed(this)) return
    this.focusRow = null
    this.#report(placeOf(this.rows, top))
  }

  #report(place: Place | null): void {
    this.#place = place
    if (place !== null) this.args.onPlace(place)
  }

  /** Shows a place at the top of the diff. After a load or a fold, its row gets the focus. */
  #show(place: Place, focus: boolean): void {
    const index = rowOfPlace(this.rows, place)
    if (index === null) return
    this.#place = place
    this.scroll.scrollTo(index)
    // A new view keeps the row of the place, but only a load or a fold gives it the focus.
    if (!focus) {
      if (this.focusRow !== null) this.focusRow = index
      return
    }
    this.focusRow = index
    this.#focusPending = true
    this.focusCount++
  }

  /** The row of the place takes the focus once after each load or fold. */
  claimFocus = (): boolean => {
    const pending = this.#focusPending
    this.#focusPending = false
    return pending
  }

  get read() {
    return this.prFrame.filesOf(this.args.frame, this.commit)
  }

  get error(): string | null {
    const read = this.read
    return read !== undefined && 'error' in read ? read.error : null
  }

  @cached get files(): DiffFile[] | null {
    const read = this.read
    return read !== undefined && 'files' in read ? inTreeOrder(read.files) : null
  }

  /** True when Kiln read the range and it changes no file, for example an empty commit. */
  get noFiles(): boolean {
    return this.files?.length === 0
  }

  get paths(): string[] {
    return (this.files ?? []).map(file => file.path)
  }

  get canSplit(): boolean {
    return this.args.layout === FrameLayout.Desktop
  }

  /** The file list is next to the diff in two panes and on the desktop, else a menu (FR-25). */
  get treeBeside(): boolean {
    return this.args.layout !== FrameLayout.Phone
  }

  get view(): View {
    return this.canSplit ? this.preferences.diffView : View.Unified
  }

  @cached get rows(): DiffRow[] {
    const { frame } = this.args
    const all = this.commit === null
    return diffRows(this.files ?? [], {
      view: this.view,
      hideWhitespace: this.preferences.hideWhitespace,
      // A thread and an annotation are on the head: a commit of the range has other lines.
      threads: all ? frame.threads : [],
      annotations: all ? annotationsOf(frame.checks) : [],
    })
  }

  @cached get starts(): number[] {
    return fileStarts(this.rows)
  }

  @cached get marks(): number[] {
    return this.rows.flatMap((row, index) =>
      row.kind === 'thread' || row.kind === 'annotation' ? [index] : [],
    )
  }

  @cached get facts(): Map<string, FileFacts> {
    const facts = new Map<string, FileFacts>()
    for (const row of this.rows)
      if (row.kind === 'file')
        facts.set(row.path, {
          counts: `+${row.additions} −${row.deletions}`,
          marks: marksText(row),
        })
    return facts
  }

  get tree(): TreeNode[] {
    return fileTree(this.paths)
  }

  /** The index of the file of the current row. */
  get currentFile(): number {
    return this.rows[this.scroll.current]?.file ?? 0
  }

  get currentPath(): string | null {
    return this.paths[this.currentFile] ?? null
  }

  get options() {
    return rangeOptions(this.args.frame)
  }

  get rangeValue(): string {
    return this.commit?.short ?? 'all'
  }

  get label(): string {
    return `Diff of ${filesText(this.paths.length)}`
  }

  opens = (url: string | null): boolean => this.host.opensUrl(url)

  /** Reads the files of the range when the tab shows it. */
  load = modifier((_element: HTMLElement, [frame, commit]: [PrFrame, FrameCommit | null]) => {
    this.prFrame.readFiles(frame, commit)
  })

  retry = (): void => {
    this.prFrame.retryFiles(this.args.frame, this.commit)
  }

  /**
   * A new list (a pull request or a range) shows the place of the route, or the top. After a
   * change of the view, of Hide whitespace or of the layout, the place stays at the top: the rows
   * of the last render give it, and the new rows give its row. A fold or an unfold changes the
   * layout, and the row of the place gets the focus (FR-25).
   */
  #shown: { key: string; rows: DiffRow[]; layout: FrameLayout } | null = null
  keepPlace = modifier(
    (_element: HTMLElement, [rows, key, layout]: [DiffRow[], string, FrameLayout]) => {
      const shown = this.#shown
      this.#shown = { key, rows, layout }
      if (shown === null || shown.key !== key) {
        if (shown !== null) queueMicrotask(() => (this.mark = this.focusRow = null))
        const place = this.args.place
        this.#place = place
        if (place !== null) queueMicrotask(() => this.#show(place, true))
        return
      }
      if (shown.rows === rows && shown.layout === layout) return
      const place = this.#place ?? placeOf(shown.rows, this.scroll.current)
      const fold = shown.layout !== layout
      queueMicrotask(() => {
        this.mark = null
        if (place !== null) this.#show(place, fold)
      })
    },
  )

  setView = (value: string | string[]): void => {
    const view = typeof value === 'string' ? View.valueFor(value) : undefined
    if (view !== undefined) this.preferences.setDiffView(view)
  }

  setWhitespace = (pressed: boolean): void => {
    this.preferences.hideWhitespace = pressed
  }

  openFile = (path: string): void => {
    const index = this.paths.indexOf(path)
    if (index < 0) return
    this.#goTo(this.starts[index] ?? 0)
  }

  /** Shows a row at the top: the route holds its place. */
  #goTo(row: number): void {
    this.mark = this.focusRow = null
    this.scroll.scrollTo(row)
    this.#report(placeOf(this.rows, row))
  }

  /** j and k: the next and the last file. n and p: the next and the last thread or annotation. */
  #key = (event: KeyboardEvent): void => {
    if (!KEYS.has(event.key) || event.ctrlKey || event.altKey || event.metaKey) return
    if (isField(event.target) || this.files === null || isHostKey(this.host.app, event)) return
    event.preventDefault()
    if (event.key === 'j') this.#goToFile(this.currentFile + 1)
    else if (event.key === 'k') this.#goToFile(this.currentFile - 1)
    else this.#goToMark(event.key === 'n')
  }

  #goToFile(file: number): void {
    const start = this.starts[file]
    if (start !== undefined) this.#goTo(start)
  }

  /** The next or the last thread or annotation, in the middle of the diff. */
  #goToMark(forward: boolean): void {
    const from = this.mark ?? (forward ? this.scroll.current - 1 : this.scroll.current)
    const next = forward
      ? this.marks.find(index => index > from)
      : this.marks.findLast(index => index < from)
    if (next === undefined) return
    this.mark = next
    this.focusRow = null
    this.scroll.scrollTo(next, 'center')
    this.#report(placeOf(this.rows, next))
  }

  keys = modifier(() => {
    document.addEventListener('keydown', this.#key)
    return () => document.removeEventListener('keydown', this.#key)
  })

  <template>
    <section
      class='kiln-files'
      aria-labelledby='kiln-files-title'
      data-layout={{@layout.value}}
      data-test-kiln-files
      {{this.load @frame this.commit}}
      {{this.keys}}
    >
      <h2 id='kiln-files-title' class='kiln-sr-only'>Files changed</h2>
      <div class='kiln-files-bar'>
        <div class='kiln-files-range'>
          <span id='kiln-range-label' class='kiln-muted'>Changes</span>
          <NativeSelect
            @size='sm'
            @value={{this.rangeValue}}
            @onValueChange={{@onRange}}
            aria-labelledby='kiln-range-label'
            as |s|
          >
            {{#each this.options key='value' as |option|}}
              <s.Option @value={{option.value}}>{{option.text}}</s.Option>
            {{/each}}
          </NativeSelect>
        </div>
        {{#if this.canSplit}}
          <ViewPicker @view={{this.view}} @onPick={{this.setView}} />
        {{/if}}
        <Toggle
          @variant='outline'
          @size='sm'
          @pressed={{this.preferences.hideWhitespace}}
          @onPressedChange={{this.setWhitespace}}
        >Hide whitespace</Toggle>
        <p class='kiln-muted kiln-files-keys'>Keys: j and k go to the next and the last file. n and
          p go to the next and the last thread.</p>
      </div>
      {{#if this.error}}
        <Empty as |e|>
          <e.Header>
            <e.Title>Kiln could not read the files: {{this.error}}</e.Title>
          </e.Header>
          <e.Content>
            <Button @variant='outline' {{on 'click' this.retry}}>Try again</Button>
          </e.Content>
        </Empty>
      {{else if this.noFiles}}
        <p class='kiln-muted' data-test-kiln-files-empty>No file changes here.</p>
      {{else if this.files}}
        <div class='kiln-files-body'>
          <FilesNav
            @beside={{this.treeBeside}}
            @count={{this.paths.length}}
            @nodes={{this.tree}}
            @facts={{this.facts}}
            @current={{this.currentPath}}
            @onOpen={{this.openFile}}
          />
          <div {{this.keepPlace this.rows this.listKey @layout}} class='kiln-files-diff'>
            <DiffView
              @scroll={{this.scroll}}
              @rows={{this.rows}}
              @paths={{this.paths}}
              @label={{this.label}}
              @mark={{this.mark}}
              @focus={{this.focusRow}}
              @focusCount={{this.focusCount}}
              @claimFocus={{this.claimFocus}}
              @opens={{this.opens}}
            />
          </div>
        </div>
      {{else}}
        <div class='kiln-files-loading' role='status'>
          <span class='kiln-muted'>Kiln reads the files.</span>
          <Skeleton class='kiln-pr-skeleton' />
          <Skeleton class='kiln-pr-skeleton' />
        </div>
      {{/if}}
    </section>
  </template>
}
