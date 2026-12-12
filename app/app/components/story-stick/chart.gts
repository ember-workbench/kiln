import Component from '@glimmer/component'
import { cached } from '@glimmer/tracking'
import { service } from '@ember/service'
import { htmlSafe, type SafeString } from '@ember/template'
import { on } from '@ember/modifier'
import { Alert, Button, ToggleGroup } from '@ember-joinery/ember'
import { LatticeTimeline } from '@ember-lattice/ember'
import {
  bandOf,
  loopOf,
  mainTeamOf,
  PlaceMode,
  reasonsOf,
  statsOf,
  stickOf,
  type SpanRange,
  type Stick,
  type StickBand,
  type StickBar,
  type StickItem,
  type StickReasons,
  type StickRequest,
} from '@kiln/tracker'
import { LANE_CHOICES } from 'kiln/controllers/stick-plan'
import { StickView } from 'kiln/enums'
import type StickRangeService from 'kiln/services/stick-range'

export interface StickChartSignature {
  Args: {
    /** The items of the stick: the work items of a plan, or the issues of a project. */
    items: readonly StickItem[]
    /** The accessible name of the timeline. */
    label: string
    mode: PlaceMode
    lanes: number
    view: StickView
    selected: string | null
    onModeChange: (mode: PlaceMode) => void
    onLanesChange: (lanes: number) => void
    onViewChange: (view: StickView) => void
    onSelect: (id: string | null) => void
  }
  Blocks: {
    /** Before the toolbar: the request of the Web Worker and the range, for a forecast panel. */
    before: [request: StickRequest, range: SpanRange | null]
    /** In the panel, after the reasons of the selected bar: the edits of a stick over issues. */
    panel: [id: string | null]
  }
}

/** A message in the place of the stick. */
interface Notice {
  title: string
  text: string
}

/** The px of a row of the timeline, as LatticeTimeline draws it by default. */
const ROW = 32
/** The px of each point on the axis. */
export const SCALE = 20
/** The px under the rows for the scroll bar of the track. */
const SCROLLBAR = 16

const MODE_WORDS: Record<string, string> = {
  blockers: 'By blockers only',
  lanes: 'One bar at a time in each lane',
}
const modeWord = (mode: PlaceMode) => MODE_WORDS[mode.value] ?? mode.value
const laneText = (lanes: number) => String(lanes)

/**
 * The chart of the story stick (Kiln Tracker FR-7 and FR-16): its items on an axis of points.
 * The schedule engine places the bars with the medians, and a Web Worker gives the range of the
 * span (FR-6, NFR-1). The toolbar sets the mode, the lanes of the main team and the view. A
 * selected bar gives its reasons in the panel.
 */
export default class StickChart extends Component<StickChartSignature> {
  @service('stick-range') declare stickRange: StickRangeService

  modes = PlaceMode.values
  views = StickView.values
  laneChoices = LANE_CHOICES

  get items(): readonly StickItem[] {
    return this.args.items
  }

  /** The team that gets the lane choice: the team with the most open items. */
  @cached
  get mainTeam(): string | null {
    return mainTeamOf(this.items)
  }

  get inLanes(): boolean {
    return this.args.mode === PlaceMode.Lanes && this.mainTeam !== null
  }

  get lanes(): Record<string, number> | undefined {
    return this.inLanes ? { [this.mainTeam!]: this.args.lanes } : undefined
  }

  get remaining(): boolean {
    return this.args.view === StickView.Left
  }

  @cached
  get stick(): Stick {
    return stickOf(this.items, {
      mode: this.args.mode,
      lanes: this.lanes,
      remaining: this.remaining,
    })
  }

  @cached
  get request(): StickRequest {
    return {
      items: this.items,
      mode: this.args.mode.value,
      lanes: this.lanes,
      remaining: this.remaining,
    }
  }

  /** The range of the span from the Web Worker, or null while it runs. */
  @cached
  get range(): SpanRange | null {
    return this.stickRange.of(this.request)
  }

  @cached
  get band(): StickBand {
    return bandOf(this.stick, this.range)
  }

  @cached
  get stats(): string[] {
    return statsOf(this.stick, this.range)
  }

  get loop(): Notice | null {
    return loopOf(this.stick)
  }

  @cached
  get reasons(): StickReasons | null {
    const id = this.args.selected
    if (id === null || !this.stick.bars.some(bar => bar.id === id)) return null
    return reasonsOf(this.stick, id, this.range?.share ?? null)
  }

  get selectedId(): string | null {
    return this.reasons === null ? null : this.args.selected
  }

  /** The three estimates of the selected bar, for the tiles of the panel. */
  get estimates(): Array<{ name: string; value: number; median: boolean }> {
    const bar = this.reasons && this.stick.bars.find(candidate => candidate.id === this.selectedId)
    if (!bar) return []
    const { min, median, max } = bar.estimate
    return [
      { name: 'Minimum', value: min, median: false },
      { name: 'Median', value: median, median: true },
      { name: 'Maximum', value: max, median: false },
    ]
  }

  clear = (): void => {
    this.args.onSelect(null)
  }

  get label(): string {
    return this.args.label
  }

  /** The height of the timeline: each row, the axis row and the band, up to 70% of the window. */
  @cached
  get heightStyle(): SafeString {
    const groups = new Set(this.stick.bars.map(bar => bar.group)).size
    const rows = this.stick.bars.length + groups + 1 + 2
    return htmlSafe(`--kiln-stick-height: ${rows * ROW + SCROLLBAR}px`)
  }

  scale = SCALE

  changeMode = (value: string | string[]): void => {
    const mode = typeof value === 'string' ? PlaceMode.valueFor(value) : undefined
    if (mode !== undefined) this.args.onModeChange(mode)
  }

  changeLanes = (value: string | string[]): void => {
    const lanes = typeof value === 'string' ? Number(value) : NaN
    if ((LANE_CHOICES as readonly number[]).includes(lanes)) this.args.onLanesChange(lanes)
  }

  changeView = (value: string | string[]): void => {
    const view = typeof value === 'string' ? StickView.valueFor(value) : undefined
    if (view !== undefined) this.args.onViewChange(view)
  }

  select = (bar: StickBar): void => {
    this.args.onSelect(bar.id)
  }

  <template>
    {{yield this.request this.range to='before'}}
    <p class='kiln-muted kiln-stick-lead'>
      The axis counts points of difficulty. No date shows.
    </p>
    <div class='kiln-stick-tools'>
      <div class='kiln-stick-choice'>
        <span id='kiln-stick-mode-label' class='kiln-muted'>Place the bars</span>
        <ToggleGroup
          @type='single'
          @value={{@mode.value}}
          @onValueChange={{this.changeMode}}
          @variant='outline'
          @size='sm'
          aria-labelledby='kiln-stick-mode-label'
          as |g|
        >
          {{#each this.modes as |mode|}}
            <g.Item @value={{mode.value}}>{{modeWord mode}}</g.Item>
          {{/each}}
        </ToggleGroup>
      </div>
      {{#if this.inLanes}}
        <div class='kiln-stick-choice'>
          <span
            id='kiln-stick-lanes-label'
            class='kiln-muted'
            data-test-kiln-stick-lanes-label
          >Lanes of {{this.mainTeam}}</span>
          <ToggleGroup
            @type='single'
            @value={{laneText @lanes}}
            @onValueChange={{this.changeLanes}}
            @variant='outline'
            @size='sm'
            aria-labelledby='kiln-stick-lanes-label'
            as |g|
          >
            {{#each this.laneChoices as |lanes|}}
              <g.Item @value={{laneText lanes}}>{{lanes}}</g.Item>
            {{/each}}
          </ToggleGroup>
          <small class='kiln-muted'>Each agent adds a lane.</small>
        </div>
      {{/if}}
      <div class='kiln-stick-choice'>
        <span id='kiln-stick-view-label' class='kiln-muted'>Show</span>
        <ToggleGroup
          @type='single'
          @value={{@view.value}}
          @onValueChange={{this.changeView}}
          @variant='outline'
          @size='sm'
          aria-labelledby='kiln-stick-view-label'
          as |g|
        >
          {{#each this.views as |view|}}
            <g.Item @value={{view.value}}>{{view.label}}</g.Item>
          {{/each}}
        </ToggleGroup>
      </div>
    </div>
    <p
      class='kiln-stick-stats'
      role='status'
      data-range={{if this.range 'ready' 'running'}}
      data-test-kiln-stick-stats
    >
      {{#each this.stats as |stat|}}
        <span data-test-kiln-stick-stat>{{stat}}</span>
      {{/each}}
    </p>
    {{#if this.loop}}
      <Alert
        @variant='destructive'
        class='kiln-notice kiln-error'
        data-test-kiln-stick-loop
        as |alert|
      >
        <alert.Title>{{this.loop.title}}</alert.Title>
        <alert.Description>{{this.loop.text}}</alert.Description>
      </Alert>
    {{/if}}
    <div class='kiln-stick-frame' style={{this.heightStyle}}>
      <LatticeTimeline
        @items={{this.stick.bars}}
        @label={{this.label}}
        @scale={{this.scale}}
        @itemHeader='Work item'
        @axisLabel='Points of difficulty'
        @band={{this.band}}
        @selectedId={{this.selectedId}}
        @onSelect={{this.select}}
        as |bar|
      >
        <span class='kiln-stick-row'><b>{{bar.id}}</b> {{bar.title}}</span>
      </LatticeTimeline>
    </div>
    {{! The legend of the tones of the stick. No Joinery or Lattice part draws a legend. }}
    <ul class='kiln-stick-legend' aria-label='Legend'>
      <li data-test-kiln-stick-key><i class='kiln-key' data-tone='done'></i>Done</li>
      <li data-test-kiln-stick-key><i class='kiln-key' data-tone='review'></i>In review</li>
      <li data-test-kiln-stick-key><i class='kiln-key' data-tone='started'></i>Started</li>
      <li data-test-kiln-stick-key><i class='kiln-key' data-tone='todo'></i>To do</li>
      <li data-test-kiln-stick-key><i class='kiln-key' data-key='critical'></i>Critical path</li>
      <li data-test-kiln-stick-key><i class='kiln-key' data-key='range'></i>Range: minimum to
        maximum</li>
      <li data-test-kiln-stick-key><i class='kiln-key' data-key='band'></i>The plan ends: minimum to
        maximum, with the median</li>
      <li data-test-kiln-stick-key><i class='kiln-key' data-tone='defaulted'></i>No estimate: the
        team default</li>
    </ul>
    <aside
      class='kiln-stick-why'
      aria-labelledby='kiln-stick-why-title'
      aria-live='polite'
      data-test-kiln-stick-why
    >
      {{#if this.reasons}}
        <div class='kiln-stick-why-head'>
          <h2 id='kiln-stick-why-title' data-test-kiln-stick-reason>{{this.reasons.title}}</h2>
          <Button @variant='outline' @size='sm' {{on 'click' this.clear}}>Clear the selection</Button>
        </div>
        <p class='kiln-muted' data-test-kiln-stick-reason>{{this.reasons.place}}</p>
        {{#if this.estimates.length}}
          {{! Three small tiles: a Joinery Card has a header and a body, too much here. }}
          <ul class='kiln-stick-estimates' aria-label='Estimates in points'>
            {{#each this.estimates as |estimate|}}
              <li
                class='kiln-stick-estimate'
                data-median={{if estimate.median 'true'}}
                data-test-kiln-stick-estimate
              ><span class='kiln-muted'>{{estimate.name}}</span>
                <b>{{estimate.value}}</b></li>
            {{/each}}
          </ul>
        {{/if}}
        {{#each this.reasons.lines as |line|}}
          <p data-test-kiln-stick-reason>{{line}}</p>
        {{/each}}
        <p class='kiln-muted' data-test-kiln-stick-reason>{{this.reasons.links}}</p>
        {{yield this.selectedId to='panel'}}
      {{else}}
        <h2 id='kiln-stick-why-title' data-test-kiln-stick-reason>Select a bar</h2>
        <p class='kiln-muted' data-test-kiln-stick-reason>
          Click a bar, or move to it with the arrow keys and press Enter. The panel gives its three
          estimates, why it starts there, and how often it sets the span.
        </p>
      {{/if}}
    </aside>
  </template>
}
