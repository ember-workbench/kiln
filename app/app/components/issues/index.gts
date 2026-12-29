import ShellToolbar from 'kiln/components/shell/toolbar'
import Component from '@glimmer/component'
import type Owner from '@ember/owner'
import { cached } from '@glimmer/tracking'
import { on } from '@ember/modifier'
import { service } from '@ember/service'
import { waitForPromise } from '@ember/test-waiters'
import { htmlSafe } from '@ember/template'
import { Breadcrumb, Button, Empty } from '@ember-joinery/ember'
import type RouterService from '@ember/routing/router-service'
import { modifier } from 'ember-modifier'
import { keyLabels, PaletteMachine } from '@scribe-ts/palette'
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
  openProjectNames,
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
import { IssuesPalette, TeamActions, type IssuesLink } from './actions.gts'
import { Glance } from './glance.gts'
import { NoTeam, Notices } from './notices.gts'
import IssuePane from './issue-pane.gts'
import { IssueBoard, IssueGroups, type Group } from './surfaces.gts'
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
  keyLabel,
  peopleOf,
  planCard,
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

/**
 * The lanes of the board: the work after triage, up to Live. Backlog is first, because an issue
 * goes there when a person accepts it: with no such lane, the issue left the list of triage and
 * did not show on the board.
 */
const BOARD_LANES: readonly StateCategory[] = [
  StateCategory.Backlog,
  StateCategory.Todo,
  StateCategory.Started,
  StateCategory.Review,
  StateCategory.Done,
  StateCategory.InRelease,
  StateCategory.Live,
]

const ROW_HEIGHT = 45
const isMacKeys = () => keyLabels('Mod+K')[0] === '⌘'
const eq = (a: unknown, b: unknown) => a === b
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')

type SwimlaneField = 'assignee' | 'priority' | 'project' | 'cycle'

/** A rank for a card at `index` of the cards of a cell. */
function rankAt(cards: readonly IssueRow[], index: number): string {
  const before = cards[index - 1]?.rank ?? null
  // Two people can give the same rank to two cards. Nothing goes between them, so the card goes
  // after the last card with that rank.
  const after = cards.slice(index).find(card => before === null || card.rank > before)
  return rankBetween(before, after?.rank ?? null)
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
    return inFlightNote(this.flight?.medians ?? 0, this.flight?.triage ?? 0)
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

  /** The tile Ranges is behind the flag tracker.forecast. */
  get rangesTile() {
    return this.forecastOn ? this.ranges : undefined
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
    if (!row || this.tracker.selected === row.id) return
    // The click can be on a button whose change was refused: its reason stays.
    const { error } = this.tracker
    this.tracker.select(row.id)
    this.tracker.error = error
  }

  /** The pages that the board of Issues has no button for: planning, insights and settings. */
  get pages(): IssuesLink[] {
    const pages: IssuesLink[] = []
    if (this.planningOn) pages.push({ name: 'Projects and cycles', route: 'planning' })
    if (this.forecastOn)
      pages.push({ name: 'Insights', route: 'estimates', query: { project: null } })
    if (this.parityOn) pages.push({ name: 'Settings', route: 'team-settings' })
    return pages
  }

  openPage = (page: IssuesLink): void => {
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

  /** The open projects, for the swimlanes and the palette. */
  get projectNames(): string[] {
    void this.tracker.revision
    return this.tracker.team ? openProjectNames(this.tracker.team) : []
  }

  /**
   * The swimlanes of the board (FR-21): each value of the rows, so no card is lost. A project with
   * no issue and "No project" have a swimlane too, so a person can move an issue there. A filter on
   * a project hides the other projects. A board with no value has no swimlanes: with an empty list
   * it would show no lanes.
   */
  get swimlanes(): string[] | undefined {
    const dimension = this.viewsOn ? this.viewState.swimlanes : null
    if (!dimension) return undefined
    const all = dimension === IssueDimension.Project && this.viewState.filters.project.length === 0
    const keys = groupKeys(this.boardRows, dimension, all ? [...this.projectNames, NONE] : [])
    return keys.length > 0 ? keys : undefined
  }

  swimlaneOf = (row: IssueRow): string =>
    this.viewState.swimlanes ? valueOf(row, this.viewState.swimlanes) : ''

  swimlaneLabel = (key: string): string =>
    this.viewState.swimlanes ? keyLabel(this.viewState.swimlanes, key, this.workflow) : key

  /** The issues in triage. They are not on the board, so the line over the board opens one. */
  get inTriage(): IssueRow[] {
    return this.rows.filter(row => row.category === StateCategory.Triage)
  }

  get boardNote(): { text: string; action: string } | null {
    const { length } = this.inTriage
    if (length === 0) return null
    return length === 1
      ? { text: '1 issue waits in triage and is not on the board yet.', action: 'Open the issue' }
      : {
          text: `${length} issues wait in triage and are not on the board yet.`,
          action: 'Open the first one',
        }
  }

  /** Opens the issue that a person chose. On a phone the panel is under the list: it comes into view. */
  open = (id: string): void => {
    this.tracker.select(id)
    if (!this.shell.phone) return
    const rendered = new Promise(resolve => requestAnimationFrame(resolve))
    void waitForPromise(
      rendered.then(() => document.querySelector('.kiln-inspector')?.scrollIntoView()),
    )
  }

  openTriage = (): void => {
    const [first] = this.inTriage
    if (first) this.open(first.id)
  }

  /** What the page says in place of the issues, when it has none to show. */
  get noIssues(): { title: string; text: string } | null {
    if (this.shownRows.length > 0) return null
    if (this.viewsOn && this.viewState.filtered)
      return {
        title: 'No issue has these filters',
        text: 'Change or clear the filters to see more issues.',
      }
    if (this.view === IssuesView.Board) return null
    return { title: 'No issues yet', text: 'Make the first one with New issue.' }
  }

  laneLabel = (lane: string) => this.workflow.find(s => s.id === lane)?.name ?? lane

  /**
   * A drop on the board: the new state, and a rank between the cards of the new cell. A drop in
   * another swimlane also sets the field of the swimlanes, for example the assignee (FR-21).
   */
  onMove = (
    row: IssueRow,
    toLane: string,
    toIndex: number,
    ...[, toSwimlane, fromSwimlane]: [fromLane?: string, toSwimlane?: string, fromSwimlane?: string]
  ): Promise<void> => {
    const dimension = this.viewState.swimlanes
    const inCell = (r: IssueRow) =>
      r.state === toLane && (!dimension || valueOf(r, dimension) === toSwimlane)
    const cards = this.boardRows.filter(r => inCell(r) && r.id !== row.id)
    const rank = rankAt(cards, toIndex)
    const field = dimension?.value as SwimlaneField | undefined
    const swimlane =
      field && toSwimlane !== undefined && toSwimlane !== fromSwimlane
        ? { field, value: toSwimlane === NONE ? null : toSwimlane }
        : undefined
    const moved = this.tracker.moveTo(row.id, toLane, rank, `the state of ${row.display}`, swimlane)
    return moved ? Promise.resolve() : Promise.reject(new Error(this.tracker.error ?? ''))
  }

  /* The palette (Tracker WI-21, FR-22) ---------------------------------------------------- */

  get paletteOn(): boolean {
    return this.flags.on(Flag.Palette)
  }

  /** The people of the team, for the command Assign. */
  get people(): string[] {
    const team = this.tracker.team
    return team ? peopleOf(team, this.rows, this.login) : []
  }

  #button: HTMLElement | null = null
  keepButton = modifier((element: HTMLElement) => {
    this.#button = element
  })

  /** The palette of the page. Its commands are for the issue of the panel now. */
  palette = this.#makePalette()

  #makePalette(): PaletteMachine {
    const commands = () =>
      issueCommands(this.tracker, this.panelRow, this.workflow, this.people, this.projectNames)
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
          if ((hit.document as unknown as IssueDoc).team === this.teamKey) this.open(hit.id)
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
    if (id) this.open(id)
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
        <:default><Breadcrumb class='kiln-crumbs kiln-issues-crumbs' as |b|>
            <b.List>
              <b.Item>Issues</b.Item>
              <b.Separator>/</b.Separator>
              <b.Item><h1><b.Page data-test-kiln-issues-title>{{this.title}}</b.Page></h1></b.Item>
            </b.List>
          </Breadcrumb></:default>
        <:actions>
          {{#if this.tracker.team}}
            <TeamActions
              @view={{this.view}}
              @views={{this.viewsOn}}
              @onPick={{this.pickView}}
              @tone={{this.syncTone}}
              @sync={{this.syncLabel}}
              @palette={{this.paletteOn}}
              @paletteKey={{this.paletteKey}}
              @openPalette={{this.openPalette}}
              @pages={{this.pages}}
              @openPage={{this.openPage}}
              @keepButton={{this.keepButton}}
            />
          {{/if}}
        </:actions>
      </ShellToolbar>
      <section class='kiln-issues'>
        {{#if this.tracker.team}}

          <IssuesPalette @on={{this.paletteOn}} @palette={{this.palette}} />

          <Notices
            @linear={{this.linearNote}}
            @offline={{this.offline}}
            @offlineTitle={{this.offlineTitle}}
            @offlineText={{this.offlineText}}
            @error={{this.tracker.error}}
          />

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

          <Glance
            @count={{this.flightCount}}
            @note={{this.inFlightNote}}
            @ranges={{this.rangesTile}}
            @plan={{this.plan}}
          />

          <div class='kiln-issues-main'>
            {{#if this.noIssues}}
              <Empty class='kiln-empty' data-test-kiln-issues-no-match as |e|>
                <e.Header>
                  <e.Title>{{this.noIssues.title}}</e.Title>
                  <e.Description>{{this.noIssues.text}}</e.Description>
                </e.Header>
              </Empty>
            {{else if this.isTable}}
              <IssueTable
                @rows={{this.shownRows}}
                @columns={{this.viewState.columns}}
                @workflow={{this.workflow}}
                @team={{this.teamKey}}
                @sheet={{this.isSheet}}
              />
            {{else if (eq this.view IssuesView.Board)}}
              {{#if this.boardNote}}
                <p class='kiln-issues-board-note' data-test-kiln-issues-board-note>
                  {{this.boardNote.text}}
                  <Button
                    type='button'
                    @variant='link'
                    @size='sm'
                    data-test-kiln-issues-open-triage
                    {{on 'click' this.openTriage}}
                  >{{this.boardNote.action}}</Button>
                </p>
              {{/if}}
              <IssueBoard
                @rows={{this.boardRows}}
                @lanes={{this.lanes}}
                @laneLabel={{this.laneLabel}}
                @swimlanes={{this.swimlanes}}
                @swimlaneOf={{this.swimlaneOf}}
                @swimlaneLabel={{this.swimlaneLabel}}
                @open={{this.panelRow.id}}
                @onMove={{this.onMove}}
                @onSelect={{this.open}}
                @peersOn={{this.tracker.peersOn}}
              />
            {{else}}
              <IssueGroups
                @groups={{this.groups}}
                @selection={{this.selection}}
                @onSelection={{this.onSelection}}
                @peersOn={{this.tracker.peersOn}}
              />
            {{/if}}
          </div>
        {{else}}
          <NoTeam @opening={{this.tracker.opening}} @unreachable={{this.tracker.unreachable}} />
        {{/if}}
      </section>
      {{#if this.tracker.team}}
        <IssuePane @row={{this.panelRow}} @now={{this.now}} @onClaim={{this.claimShown}} />
      {{/if}}
    </div>
  </template>
}
