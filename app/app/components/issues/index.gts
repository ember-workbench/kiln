import ShellInspector from 'kiln/components/shell/inspector'
import ShellToolbar from 'kiln/components/shell/toolbar'
import RowsSkeleton from 'kiln/components/shell/rows-skeleton'
import Component from '@glimmer/component'
import type Owner from '@ember/owner'
import { cached } from '@glimmer/tracking'
import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { service } from '@ember/service'
import { htmlSafe, type SafeString } from '@ember/template'
import {
  Alert,
  Avatar,
  Badge,
  Breadcrumb,
  Button,
  DropdownMenu,
  Empty,
  Icon,
  ToggleGroup,
} from '@ember-joinery/ember'
import type RouterService from '@ember/routing/router-service'
import { modifier } from 'ember-modifier'
import { CommandPalette, keyLabels, PaletteMachine } from '@scribe-ts/palette'
import { LatticeBoard, LatticeList } from '@ember-lattice/ember'
import { Ellipsis, WifiOff } from 'lucide'
import { PlaceMode, RANGE_TARGET, StateCategory } from '@kiln/tracker'
import {
  customFields,
  DocProblem,
  fieldFilters,
  fieldValues,
  filterByFields,
  filterRows,
  groupKeys,
  inFlight,
  IssueDimension,
  issueStick,
  listedIssues,
  progressOf,
  ProjectStatus,
  projects,
  NONE,
  rankBetween,
  rangeTally,
  savedViews,
  valueOf,
  type IssueRow,
  type SavedView,
  type WorkflowState,
} from '@kiln/tracker-docs'
import { Flag, IssuesView, SyncState } from 'kiln/enums'
import type ClockService from 'kiln/services/clock'
import type FlagsService from 'kiln/services/flags'
import type ShellService from 'kiln/services/shell'
import type HostService from 'kiln/services/host'
import type StickRangeService from 'kiln/services/stick-range'
import type TrackerService from 'kiln/services/tracker'
import IssuePanel from './panel.gts'
import NewIssue from './new-issue.gts'
import IssueTable from './issue-table.gts'
import ViewTools from './view-tools.gts'
import {
  hitLabel,
  ISSUE_INDEX,
  IssueSearch,
  issueCommands,
  remoteSearch,
  type IssueDoc,
} from './palette.ts'
import { ViewState } from './view-state.ts'
import {
  groupNote,
  inFlightNote,
  issueCount,
  listWords,
  offlineTitle,
  times,
  keyLabel,
  planCard,
  PRIORITY,
  rangeNote,
  syncLabel,
} from './text.ts'

/** The order of the groups of the list, as the Issues board has them. */
const GROUP_ORDER: readonly StateCategory[] = [
  StateCategory.Triage,
  StateCategory.Started,
  StateCategory.Review,
  StateCategory.Backlog,
  StateCategory.Todo,
  StateCategory.Done,
  StateCategory.InRelease,
  StateCategory.Live,
  StateCategory.Canceled,
]

/** The lanes of the board: the work after triage, up to Live. */
const BOARD_LANES: readonly StateCategory[] = [
  StateCategory.Todo,
  StateCategory.Started,
  StateCategory.Review,
  StateCategory.InRelease,
  StateCategory.Live,
]

const ROW_HEIGHT = 45
const isMacKeys = () => keyLabels('Mod+K')[0] === '⌘'
const eq = (a: unknown, b: unknown) => a === b
const idOf = (row: IssueRow) => row.id
const keyOf = (row: IssueRow) => `${row.display} ${row.title}`
const initial = (login: string) => login.charAt(0).toUpperCase()
// shortcut: an issue keeps its assignee as a login, so an agent shows by the prefix agent-. Use the
// kind of the actor when the document keeps it for an assignee.
const isAgent = (login: string) => login.startsWith('agent-')
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')

interface Group {
  key: string
  name: string
  rows: IssueRow[]
  note: string
  style: SafeString
}

/** One issue in a row of the list or on a card of the board. */
const IssueLine: TOC<{ Args: { row: IssueRow; peers: string[] } }> = <template>
  <div class='kiln-issue-row' data-test-kiln-issue-row>
    {{#let (prio @row) as |p|}}
      {{#if p}}
        <span class='kiln-issue-prio' data-priority={{@row.priority.value}}><span
            aria-hidden='true'
          >{{p.mark}}</span>
          <span class='kiln-sr-only'>{{p.name}}</span></span>
      {{/if}}
    {{/let}}
    <span class='kiln-issue-key'>{{@row.display}}</span>
    <span class='kiln-issue-title'>{{@row.title}}</span>
    {{#let (times @row.estimate) as |pt|}}
      <Badge @variant='outline' class='kiln-issue-points' data-empty={{if pt.range 'false' 'true'}}>
        <strong>{{pt.median}}</strong>
        {{pt.range}}
      </Badge>
    {{/let}}
    {{#if @row.assignee}}
      <Avatar
        @size='sm'
        class='kiln-issue-avatar'
        data-agent={{if (isAgent @row.assignee) 'true' 'false'}}
        aria-hidden='true'
        as |a|
      >
        <a.Fallback>{{initial @row.assignee}}</a.Fallback>
      </Avatar>
      <span class='kiln-sr-only'>Assignee: {{@row.assignee}}</span>
    {{else}}
      <span class='kiln-issue-avatar kiln-issue-nobody' aria-hidden='true'>–</span>
      <span class='kiln-sr-only'>No assignee</span>
    {{/if}}
    {{! FR-31: each other person who has the issue open now. }}
    {{#each @peers as |login|}}
      {{! The assignee has an avatar already: the board shows one. }}
      {{#unless (eq login @row.assignee)}}
        <Avatar @size='sm' class='kiln-issue-avatar kiln-issue-peer' aria-hidden='true' as |a|>
          <a.Fallback>{{initial login}}</a.Fallback>
        </Avatar>
      {{/unless}}
      <span class='kiln-sr-only'>Open now: {{login}}</span>
    {{/each}}
  </div>
</template>

function prio(row: IssueRow) {
  return PRIORITY.get(row.priority) ?? null
}

/**
 * The issues of a team (Kiln Tracker WI-13), as the Issues design board has them: the list by
 * state or the board, the team at a glance, the sync of the local copy, and the issue panel.
 * Each read uses the local copy of the team document, so the page works with no network.
 */
export default class IssuesPage extends Component {
  @service declare tracker: TrackerService
  @service declare clock: ClockService
  @service declare flags: FlagsService
  @service declare shell: ShellService
  @service declare host: HostService
  @service declare router: RouterService
  @service('stick-range') declare stickRange: StickRangeService

  /** The view now: the surface, the filters, the groups, the swimlanes and the columns. */
  viewState = new ViewState()

  get view(): IssuesView {
    return this.viewState.layout
  }

  /** Projects, cycles, triage and the inbox (Tracker WI-22, FR-23). */
  get planningOn(): boolean {
    return this.flags.on(Flag.Planning)
  }

  /** The forecasts in time, the range check and the hints (Tracker WI-23, FR-24 to FR-26). */
  get forecastOn(): boolean {
    return this.flags.on(Flag.Forecast)
  }

  /**
   * The Plan card of the Issues board: the forecast of the first started project with days
   * left (FR-24). Null with no such project. The Web Worker of the stick gives the forecast.
   */
  @cached
  get plan(): { big: string; note: string } | null {
    void this.tracker.revision
    const team = this.tracker.team
    if (!team || !this.forecastOn) return null
    const progress = progressOf(team).projects
    const project = projects(team).find(
      p =>
        p.status === ProjectStatus.Started &&
        (progress.find(row => row.name === p.name)?.left ?? 0) > 0,
    )
    if (!project) return null
    const row = progress.find(r => r.name === project.name)!
    const stick = issueStick(team, { project: project.name })
    const outlook = this.stickRange.outlook({
      items: stick.items,
      mode: PlaceMode.Blockers.value,
      history: stick.history,
    })
    return planCard(project.name, row, outlook?.forecast ?? null, stick.history.live)
  }

  /** The table, the sheet, the swimlanes and the saved views (Tracker WI-20, FR-21). */
  get viewsOn(): boolean {
    return this.flags.on(Flag.Views)
  }

  get login(): string {
    return this.tracker.source?.login ?? ''
  }

  get savedViews(): SavedView[] {
    void this.tracker.revision
    return this.tracker.team && this.viewsOn ? savedViews(this.tracker.team, this.login) : []
  }

  /** Issue types, custom fields, templates and rules (Tracker WI-26, FR-29). */
  get parityOn(): boolean {
    return this.flags.on(Flag.Parity)
  }

  /** The rows that the filters of the view keep, with the filters on custom fields (FR-29). */
  get shownRows(): IssueRow[] {
    if (!this.viewsOn) return this.rows
    const rows = filterRows(this.rows, this.viewState.filters)
    const team = this.tracker.team
    return this.parityOn && team
      ? filterByFields(team, rows, fieldFilters(this.viewState.fields))
      : rows
  }

  /** The choices of the filter on custom fields: each value that an issue has, "Size: M". */
  get fieldOptions(): { value: string; text: string }[] {
    void this.tracker.revision
    const team = this.tracker.team
    if (!team || !this.parityOn) return []
    const fields = customFields(team)
    const seen = new Map<string, string>()
    for (const row of this.rows)
      for (const [id, value] of fieldValues(team, row.id)) {
        const field = fields.find(f => f.id === id)
        if (field) seen.set(`${id}=${value}`, `${field.name}: ${value}`)
      }
    return [...seen]
      .map(([value, text]) => ({ value, text }))
      .sort((a, b) => a.text.localeCompare(b.text))
  }

  get isTable(): boolean {
    return this.view === IssuesView.Table || this.view === IssuesView.Sheet
  }

  get isSheet(): boolean {
    return this.view === IssuesView.Sheet
  }

  get now(): number {
    return this.clock.clock.now()
  }

  get teamKey(): string {
    void this.tracker.revision
    return this.tracker.team?.team().key ?? 'Team'
  }

  get title(): string {
    const name = this.tracker.team?.team().name ?? ''
    return name ? `${this.teamKey} · ${name}` : this.teamKey
  }

  get rows(): IssueRow[] {
    void this.tracker.revision
    return this.tracker.team ? listedIssues(this.tracker.team, this.now) : []
  }

  get workflow(): readonly WorkflowState[] {
    void this.tracker.revision
    return this.tracker.team?.team().workflow ?? []
  }

  get flight() {
    void this.tracker.revision
    return this.tracker.team ? inFlight(this.tracker.team) : null
  }

  get flightCount(): string {
    return issueCount(this.flight?.count ?? 0)
  }

  get inFlightNote(): string {
    return inFlightNote(this.flight?.medians ?? 0, this.flight?.unestimated ?? 0)
  }

  get ranges() {
    void this.tracker.revision
    const tally = this.tracker.team
      ? rangeTally(this.tracker.team)
      : { count: 0, inside: 0, rate: 0 }
    return {
      rate: `${Math.round(tally.rate * 100)}%`,
      target: `target ${Math.round(RANGE_TARGET * 100)}%`,
      note: rangeNote(tally, RANGE_TARGET),
    }
  }

  get groups(): Group[] {
    const rows = this.shownRows
    const dimension = this.viewsOn ? this.viewState.group : IssueDimension.State
    const keys =
      dimension === IssueDimension.State
        ? [...this.workflow]
            .sort((a, b) => GROUP_ORDER.indexOf(a.category) - GROUP_ORDER.indexOf(b.category))
            .map(state => state.id)
        : groupKeys(rows, dimension)
    return keys
      .map(key => {
        const inGroup = rows.filter(row => valueOf(row, dimension) === key)
        // The border over the list takes 1 px of the height.
        const height = Math.min(inGroup.length, 10) * ROW_HEIGHT + 1
        return {
          key,
          name: keyLabel(dimension, key, this.workflow),
          rows: inGroup,
          note: groupNote(inGroup),
          style: htmlSafe(`block-size: ${height}px`),
        }
      })
      .filter(group => group.rows.length > 0)
  }

  get selection(): ReadonlySet<string> {
    return new Set(this.panelRow ? [this.panelRow.id] : [])
  }

  get selectedRow(): IssueRow | null {
    return this.rows.find(row => row.id === this.tracker.selected) ?? null
  }

  get syncLabel(): string {
    // A Linear-backed team keeps no edit in the local copy (FR-27).
    if (this.tracker.linearBacked && this.offline) return 'Offline'
    return syncLabel(this.tracker.sync, this.tracker.waiting.length)
  }

  get syncTone(): string {
    return this.tracker.sync.tone
  }

  get offline(): boolean {
    return this.tracker.sync === SyncState.Offline
  }

  get offlineTitle(): string {
    if (this.tracker.linearBacked) return 'Offline: this team needs the network'
    return offlineTitle(this.tracker.waiting.length)
  }

  /** The note of a Linear-backed team (FR-27), behind the flag tracker.linear. */
  get linearNote(): boolean {
    return this.tracker.linearBacked && this.flags.on(Flag.Linear)
  }

  get offlineText(): string {
    if (this.tracker.linearBacked) return DocProblem.LinearBacked.word
    const words = listWords(this.tracker.waiting)
    return words
      ? `You edit the local copy. Kiln sends ${words} when the network comes back.`
      : 'You edit the local copy. Kiln sends each edit when the network comes back.'
  }

  /**
   * The issue of the panel. With no issue open, the panel shows the issue that another person has
   * open now, else the first issue of the list (board Issues), until the user closes the panel.
   * The shown issue goes to the peers only when the user picks it or edits it (`claimShown`).
   */
  get panelRow(): IssueRow | null {
    if (this.selectedRow || this.tracker.selected !== null || this.tracker.closed)
      return this.selectedRow
    const peer = this.rows.find(row => this.tracker.peersOn(row.id).length > 0)
    return peer ?? this.groups[0]?.rows[0] ?? null
  }

  /**
   * A click or a change in the panel of the issue that it shows by default selects that issue,
   * and tells the peers. It runs after the control, so a link to another issue opens that one.
   */
  claimShown = (): void => {
    const row = this.panelRow
    if (row && this.tracker.selected !== row.id) this.tracker.select(row.id)
  }

  /** The pages that the board of Issues has no button for: planning, insights and settings. */
  get pages(): { name: string; route: string; query?: Record<string, unknown> }[] {
    const pages: { name: string; route: string; query?: Record<string, unknown> }[] = []
    if (this.planningOn) pages.push({ name: 'Projects and cycles', route: 'planning' })
    if (this.forecastOn)
      pages.push({ name: 'Insights', route: 'estimates', query: { project: null } })
    if (this.parityOn) pages.push({ name: 'Settings', route: 'team-settings' })
    return pages
  }

  get hasMore(): boolean {
    return this.paletteOn || this.pages.length > 0
  }

  openPage = (page: { route: string; query?: Record<string, unknown> }): void => {
    void this.router.transitionTo(page.route, { queryParams: page.query ?? {} })
  }

  /* The board ---------------------------------------------------------------------------- */

  get lanes(): string[] {
    return BOARD_LANES.flatMap(category => {
      const state = this.workflow.find(s => s.category === category)
      return state ? [state.id] : []
    })
  }

  get boardRows(): IssueRow[] {
    const lanes = new Set(this.lanes)
    return this.shownRows.filter(row => lanes.has(row.state))
  }

  /** The swimlanes of the board (FR-21): each value of the rows, so no card is lost. */
  get swimlanes(): string[] | undefined {
    const dimension = this.viewsOn ? this.viewState.swimlanes : null
    return dimension ? groupKeys(this.boardRows, dimension) : undefined
  }

  swimlaneOf = (row: IssueRow): string =>
    this.viewState.swimlanes ? valueOf(row, this.viewState.swimlanes) : ''

  swimlaneLabel = (key: string): string =>
    this.viewState.swimlanes ? keyLabel(this.viewState.swimlanes, key, this.workflow) : key

  get boardNote(): string {
    const triage = this.flight?.triage ?? 0
    const waits = triage === 1 ? '1 issue waits' : `${triage} issues wait`
    return `The board shows the work after triage. ${waits} in triage.`
  }

  laneOf = (row: IssueRow) => row.state
  laneLabel = (lane: string) => this.workflow.find(s => s.id === lane)?.name ?? lane

  /**
   * A drop on the board: the new state, and a rank between the cards of the new cell. A drop in
   * another swimlane also sets the field of the swimlanes, for example the assignee (FR-21).
   */
  onMove = (
    row: IssueRow,
    toLane: string,
    toIndex: number,
    _fromLane?: string,
    toSwimlane?: string,
    fromSwimlane?: string,
  ): Promise<void> => {
    const dimension = this.viewState.swimlanes
    const inCell = (r: IssueRow) =>
      r.state === toLane && (!dimension || valueOf(r, dimension) === toSwimlane)
    const cards = this.boardRows.filter(r => inCell(r) && r.id !== row.id)
    const before = cards[toIndex - 1]?.rank ?? null
    // Two people can give the same rank to two cards. Nothing goes between them, so the card goes
    // after the last card with that rank.
    const after = cards.slice(toIndex).find(r => before === null || r.rank > before)
    const rank = rankBetween(before, after?.rank ?? null)
    const field = dimension?.value as 'assignee' | 'priority' | 'project' | 'cycle' | undefined
    const swimlane =
      field && toSwimlane !== undefined && toSwimlane !== fromSwimlane
        ? { field, value: toSwimlane === NONE ? null : toSwimlane }
        : undefined
    const moved = this.tracker.moveTo(row.id, toLane, rank, `the state of ${row.display}`, swimlane)
    return moved ? Promise.resolve() : Promise.reject(new Error(this.tracker.error ?? ''))
  }

  /** Enter on a card opens its issue: the board keeps Space for a move. */
  onBoardKey = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLElement)) return
    const id = event.target.closest<HTMLElement>('[data-item-id]')?.dataset['itemId']
    if (id) this.tracker.select(id)
  }

  /* The palette (Tracker WI-21, FR-22) ---------------------------------------------------- */

  get paletteOn(): boolean {
    return this.flags.on(Flag.Palette)
  }

  /** The assignees of the team and the user, for the command Assign. */
  get people(): string[] {
    return [...new Set([this.login, ...this.rows.flatMap(row => row.assignee ?? [])])]
      .filter(Boolean)
      .sort()
  }

  #button: HTMLElement | null = null
  keepButton = modifier((element: HTMLElement) => {
    this.#button = element
  })

  /** The palette of the page. Its commands are for the issue of the panel now. */
  palette = this.#makePalette()

  #makePalette(): PaletteMachine {
    const commands = () => issueCommands(this.tracker, this.panelRow, this.workflow, this.people)
    return new PaletteMachine({
      // A getter: the palette reads it each time, so each title names the issue now.
      get commands() {
        return commands()
      },
      // The palette closes after a run with the focus nowhere, so Mod+Z on the page would not
      // reach the page. The button of the palette takes the focus again.
      onResult: () => {
        this.claimShown()
        this.#button?.focus()
      },
      search: {
        provider: new IssueSearch(this.tracker, remoteSearch(this.host.host?.kilnServer)),
        index: ISSUE_INDEX,
        label: hitLabel,
        onSelect: hit => {
          // shortcut: the app opens one team room, so a hit of another team only shows. Open
          // its team when the app opens more than one team room.
          if ((hit.document as unknown as IssueDoc).team === this.teamKey)
            this.tracker.select(hit.id)
        },
      },
    })
  }

  /** With the palette, ⌘K is the palette's, not the search of the sidebar. */
  #searchKey = false

  constructor(owner: Owner, args: object) {
    super(owner, args)
    this.#searchKey = this.shell.claimSearchKey(this.paletteOn)
  }

  /** The page owns the palette, so the page stops its statechart and the loads in it. */
  override willDestroy(): void {
    this.shell.releaseSearchKey(this.#searchKey)
    this.palette.stop()
    super.willDestroy()
  }

  /** ⌘K on macOS, Ctrl+K elsewhere, as the board shows it. */
  paletteKey = keyLabels('Mod+K').join(isMacKeys() ? '' : '+')

  /**
   * The item of the menu sends the open key of the palette from the button of the menu: the palette
   * then keeps the button, and gives it the focus again when it closes. So Mod+Z on the page
   * works after a command.
   */
  openPalette = () => {
    const button = this.#button
    if (!button) return
    button.focus()
    const mac = isMacKeys()
    button.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', metaKey: mac, ctrlKey: !mac, bubbles: true }),
    )
  }

  /* The actions -------------------------------------------------------------------------- */

  pickView = (value: string | string[]) => {
    const view = IssuesView.valueFor(Array.isArray(value) ? (value[0] ?? '') : value)
    if (view) this.viewState.layout = view
  }

  saveView = (name: string, owner: string | null) => {
    const id = this.tracker.saveView(this.viewState.input(name, owner))
    if (id) this.viewState.saved = id
  }

  deleteView = (view: SavedView) => {
    if (this.tracker.deleteView(view.id, view.name)) this.viewState.open(null)
  }

  onSelection = (selection: Set<string>) => {
    const [id] = selection
    if (id) this.tracker.select(id)
  }

  /** Mod+Z and Mod+Shift+Z: the undo and the redo of this person only (FR-31). */
  onKey = (event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return
    if (isTyping(event.target)) return
    event.preventDefault()
    if (event.shiftKey) this.tracker.redo()
    else this.tracker.undo()
  }

  <template>
    {{! The page takes Mod+Z for the undo of this person. }}
    {{! template-lint-disable no-invalid-interactive }}
    <div class='kiln-page' data-test-kiln-issues {{on 'keydown' this.onKey}}>
      <ShellToolbar>
        <:default><Breadcrumb class='kiln-crumbs' as |b|>
            <b.List>
              <b.Item>Issues</b.Item>
              <b.Separator>/</b.Separator>
              <b.Item><b.Page data-test-kiln-issues-title>{{this.title}}</b.Page></b.Item>
            </b.List>
          </Breadcrumb></:default>
        <:actions>
          {{#if this.tracker.team}}
            <ToggleGroup
              @type='single'
              @value={{this.view.value}}
              @onValueChange={{this.pickView}}
              @size='sm'
              aria-label='View'
              class='kiln-segmented'
              as |g|
            >
              <g.Item @value={{IssuesView.List.value}}>List</g.Item>
              <g.Item @value={{IssuesView.Board.value}}>Board</g.Item>
              {{#if this.viewsOn}}
                <g.Item @value={{IssuesView.Table.value}}>Table</g.Item>
                <g.Item @value={{IssuesView.Sheet.value}}>Sheet</g.Item>
              {{/if}}
            </ToggleGroup>
            <span
              class='kiln-sync'
              data-tone={{this.syncTone}}
              role='status'
              data-test-kiln-issues-sync
            ><i aria-hidden='true'></i>{{this.syncLabel}}</span>
            <NewIssue />
            {{#if this.hasMore}}
              <DropdownMenu @name='issues-more' as |m|>
                <Button
                  @variant='ghost'
                  @size='icon'
                  class='kiln-toolbar-icon'
                  aria-label='More'
                  {{m.trigger}}
                  {{this.keepButton}}
                ><Icon @icon={{Ellipsis}} @size={{18}} /></Button>
                <m.Content data-test-kiln-issues-menu>
                  {{#if this.paletteOn}}
                    <m.Item @onSelect={{this.openPalette}} data-test-kiln-palette-button>Search or
                      run a command
                      <m.Shortcut>{{this.paletteKey}}</m.Shortcut></m.Item>
                  {{/if}}
                  {{#each this.pages as |page|}}
                    <m.Item @onSelect={{fn this.openPage page}}>{{page.name}}</m.Item>
                  {{/each}}
                </m.Content>
              </DropdownMenu>
            {{/if}}
          {{/if}}
        </:actions>
      </ShellToolbar>
      <section class='kiln-issues'>
        {{#if this.tracker.team}}

          {{#if this.paletteOn}}
            <CommandPalette
              @palette={{this.palette}}
              @label='Search or run a command'
              @placeholder='Search or run a command'
            />
          {{/if}}

          {{#if this.linearNote}}
            <Alert class='kiln-issues-linear' data-test-kiln-issues-linear as |alert|>
              <alert.Title>Linear backs this team</alert.Title>
              <alert.Description>Kiln sends each edit to Linear first. The issues change when Linear
                has the edit.</alert.Description>
            </Alert>
          {{/if}}

          {{#if this.offline}}
            <Alert class='kiln-issues-offline' data-test-kiln-issues-offline as |alert|>
              <Icon @icon={{WifiOff}} @size={{18}} />
              <alert.Title>{{this.offlineTitle}}</alert.Title>
              <alert.Description>{{this.offlineText}}</alert.Description>
            </Alert>
          {{/if}}

          {{#if this.tracker.error}}
            <Alert @variant='destructive' class='kiln-error' as |alert|>
              <alert.Description
                data-test-kiln-issues-error
              >{{this.tracker.error}}</alert.Description>
            </Alert>
          {{/if}}

          {{#if this.viewsOn}}
            <ViewTools
              @state={{this.viewState}}
              @rows={{this.rows}}
              @workflow={{this.workflow}}
              @views={{this.savedViews}}
              @login={{this.login}}
              @onSave={{this.saveView}}
              @onDelete={{this.deleteView}}
              @fieldOptions={{this.fieldOptions}}
            />
          {{/if}}

          <section aria-label='The team at a glance' class='kiln-issues-glance'>
            <section class='kiln-issues-tile' data-test-kiln-issues-glance>
              <h2 class='kiln-inspector-title'>In flight</h2>
              <p class='kiln-issues-big'>{{this.flightCount}}</p>
              <p class='kiln-issues-note'>{{this.inFlightNote}}</p>
            </section>
            {{#if this.forecastOn}}
              <section class='kiln-issues-tile' data-test-kiln-issues-glance>
                <h2 class='kiln-inspector-title'>Ranges</h2>
                <p class='kiln-issues-big'>{{this.ranges.rate}}
                  <span class='kiln-issues-target'>{{this.ranges.target}}</span></p>
                <p class='kiln-issues-note'>{{this.ranges.note}}</p>
              </section>
              {{#if this.plan}}
                <section class='kiln-issues-tile' data-test-kiln-issues-glance>
                  <h2 class='kiln-inspector-title'>Plan</h2>
                  <p class='kiln-issues-big'>{{this.plan.big}}</p>
                  <p class='kiln-issues-note'>{{this.plan.note}}</p>
                </section>
              {{/if}}
            {{/if}}
          </section>

          <div class='kiln-issues-main'>
            {{#if this.isTable}}
              <IssueTable
                @rows={{this.shownRows}}
                @columns={{this.viewState.columns}}
                @workflow={{this.workflow}}
                @team={{this.teamKey}}
                @sheet={{this.isSheet}}
              />
            {{else if (eq this.view IssuesView.Board)}}
              <p class='kiln-muted' data-test-kiln-issues-board-note>{{this.boardNote}}</p>
              {{! Enter on a card opens the issue; the board itself keeps Space and the arrows. }}
              {{! template-lint-disable no-invalid-interactive }}
              <div class='kiln-issues-board' {{on 'keydown' this.onBoardKey}}>
                <LatticeBoard
                  @items={{this.boardRows}}
                  @label='Board of the issues by state'
                  @lanes={{this.lanes}}
                  @laneOf={{this.laneOf}}
                  @laneLabel={{this.laneLabel}}
                  @swimlanes={{this.swimlanes}}
                  @swimlaneOf={{this.swimlaneOf}}
                  @swimlaneLabel={{this.swimlaneLabel}}
                  @getItemId={{idOf}}
                  @cardLabel={{keyOf}}
                  @onMove={{this.onMove}}
                  @headingLevel={{2}}
                  as |row|
                >
                  {{! A click selects the issue; the board has no selection of its own. }}
                  <div
                    class='kiln-issue-card'
                    data-selected={{if (eq row.id this.panelRow.id) 'true' 'false'}}
                    {{on 'click' (fn this.tracker.select row.id)}}
                  >
                    <IssueLine @row={{row}} @peers={{this.tracker.peersOn row.id}} />
                  </div>
                </LatticeBoard>
              </div>
            {{else}}
              {{#each this.groups key='key' as |group|}}
                <section class='kiln-issues-group'>
                  <h2 class='kiln-issues-h2' data-test-kiln-issues-group>{{group.name}}
                    <span class='kiln-muted'>{{group.note}}</span></h2>
                  <div class='kiln-issues-list' style={{group.style}}>
                    <LatticeList
                      @items={{group.rows}}
                      @label={{group.name}}
                      @role='listbox'
                      @getItemId={{idOf}}
                      @estimateSize={{45}}
                      @selection={{this.selection}}
                      @onSelectionChange={{this.onSelection}}
                      as |row|
                    >
                      <IssueLine @row={{row}} @peers={{this.tracker.peersOn row.id}} />
                    </LatticeList>
                  </div>
                </section>
              {{/each}}
            {{/if}}
          </div>
        {{else if this.tracker.opening}}
          <RowsSkeleton @status='Kiln opens the issues of your team.' />
        {{else if this.tracker.unreachable}}
          <Empty class='kiln-empty' data-test-kiln-issues-empty as |e|>
            <e.Header>
              <e.Title>The Kiln server does not answer</e.Title>
              <e.Description>Kiln cannot read your teams now. Open this page again to try again.</e.Description>
            </e.Header>
          </Empty>
        {{else}}
          <Empty class='kiln-empty' data-test-kiln-issues-empty as |e|>
            <e.Header>
              <e.Title>You are in no team</e.Title>
              <e.Description>The issues come from the team rooms of the Kiln server. Ask an owner to
                add your GitHub login to a team.</e.Description>
            </e.Header>
          </Empty>
        {{/if}}
      </section>
      {{#if this.tracker.team}}
        {{#if this.panelRow}}
          <ShellInspector
            @label='Issue {{this.panelRow.display}}'
            @width={{360}}
            {{on 'click' this.claimShown}}
            {{on 'change' this.claimShown}}
          >
            <IssuePanel @row={{this.panelRow}} @now={{this.now}} />
          </ShellInspector>
        {{else}}
          <ShellInspector @label='Issue' @width={{360}}>
            <div class='kiln-inspector-body'>
              <Empty class='kiln-issue-empty' as |e|>
                <e.Header>
                  <e.Title>Open an issue</e.Title>
                  <e.Description>Select a row or a card to see its estimate, its stages and its
                    history.</e.Description>
                </e.Header>
              </Empty>
            </div>
          </ShellInspector>
        {{/if}}
      {{/if}}
    </div>
  </template>
}
