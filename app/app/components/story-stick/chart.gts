import Component from '@glimmer/component'
import { cached, tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { htmlSafe, type SafeString } from '@ember/template'
import { Alert } from '@ember-joinery/ember'
import { LatticeTimeline } from '@ember-lattice/ember'
import { modifier } from 'ember-modifier'
import {
  bandOf,
  loopOf,
  mainTeamOf,
  nextBarOf,
  PlaceMode,
  planEndsText,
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
import ShellInspector from 'kiln/components/shell/inspector'
import { Legend, StickTools, Why, type StickEstimate } from './chart-parts.gts'
import { axisEndOf, fitScale } from './scale.ts'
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
    /** True on the page of the story stick: the panel of the bar is the inspector of the shell. */
    inspector?: boolean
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
/** The px of each day on the axis. */
export const SCALE = 20
/** On the page of the story stick, 55 days of a plan fit a chart of 860 px (board Stick). */
const PAGE_SCALE = 10.5
/** The width of the column of row titles of LatticeTimeline, in px (its default). */
const HEADER = 280
/** The step of the ticks of the axis. */
const STEP = 5
/** The px under the rows for the scroll bar of the track. */
const SCROLLBAR = 16

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** A line of the stats with its numbers in bold, as the board has it: "Span <b>30 to 53</b> …". */
export const emphasize = (text: string): SafeString =>
  htmlSafe(escape(text).replace(/\d[\d,.]*(?: to \d[\d,.]*)?/g, '<b>$&</b>'))

/**
 * The chart of the story stick (Kiln Tracker FR-7 and FR-16): its items on an axis of days.
 * The schedule engine places the bars with the medians, and a Web Worker gives the range of the
 * span (FR-6, NFR-1). The toolbar sets the mode, the lanes of the main team and the view. A
 * selected bar gives its reasons in the panel.
 */
export default class StickChart extends Component<StickChartSignature> {
  @service('stick-range') declare stickRange: StickRangeService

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

  /**
   * The bars for the timeline. Board Stick draws no blocker arrows, so the timeline gets no
   * links: the panel of a bar names what blocks it.
   */
  @cached
  get bars(): StickBar[] {
    return this.stick.bars.map(bar => ({ ...bar, after: [] }))
  }

  /** The selected bar, or at the start the next bar to do (board Stick selects WI-7). */
  get selected(): string | null {
    return this.args.selected ?? nextBarOf(this.stick)
  }

  @cached
  get reasons(): StickReasons | null {
    const id = this.selected
    if (id === null || !this.stick.bars.some(bar => bar.id === id)) return null
    return reasonsOf(this.stick, id, this.range?.share ?? null)
  }

  get selectedId(): string | null {
    return this.reasons === null ? null : this.selected
  }

  /** The three estimates of the selected bar, for the tiles of the panel. */
  get estimates(): StickEstimate[] {
    const bar = this.reasons && this.stick.bars.find(candidate => candidate.id === this.selectedId)
    if (!bar) return []
    const { min, median, max } = bar.estimate
    return [
      { name: 'optimistic', value: min, median: false },
      { name: 'likely', value: median, median: true },
      { name: 'pessimistic', value: max, median: false },
    ]
  }

  get planEnds(): string {
    return planEndsText(this.range)
  }

  /** The tone key of the legend: the team default shows only when a bar has it. */
  get hasDefaulted(): boolean {
    return this.stick.bars.some(bar => bar.defaulted)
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

  /** The inner width of the frame of the chart, in px: 0 before the first measure. */
  @tracked frameWidth = 0

  /** Measures the frame of the chart on the page, so that the chart fills it (board Stick). */
  measure = modifier((element: HTMLElement) => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) this.frameWidth = entry.contentRect.width
    })
    observer.observe(element)
    return () => observer.disconnect()
  })

  /** On the page, the axis ends at a full step, as the 0 to 55 of board Stick. */
  get axisEnd(): number | undefined {
    return this.args.inspector ? axisEndOf(this.bars, this.band, STEP) : undefined
  }

  /**
   * On the page, the chart fills the width of its frame (board Stick at 2560 px), with 860 px
   * at the least. In the issues, the scale stays at SCALE.
   */
  get scale(): number {
    if (!this.args.inspector) return SCALE
    return fitScale({
      frame: this.frameWidth,
      header: HEADER,
      axisEnd: this.axisEnd ?? 0,
      least: PAGE_SCALE,
    })
  }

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
    <StickTools
      @mode={{@mode}}
      @lanes={{@lanes}}
      @view={{@view}}
      @laneTeam={{if this.inLanes this.mainTeam}}
      @onMode={{this.changeMode}}
      @onLanes={{this.changeLanes}}
      @onView={{this.changeView}}
    />
    <div class='kiln-stick-body'>
      <ul
        class='kiln-stick-stats'
        aria-label='Summary'
        aria-live='polite'
        data-range={{if this.range 'ready' 'running'}}
        data-test-kiln-stick-stats
      >
        {{#each this.stats as |stat|}}
          <li data-test-kiln-stick-stat>{{emphasize stat}}</li>
        {{/each}}
      </ul>
      <p class='kiln-muted kiln-stick-lead'>
        The axis counts estimated days. No date shows.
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
      <div class='kiln-stick-frame' style={{this.heightStyle}} {{this.measure}}>
        <LatticeTimeline
          @items={{this.bars}}
          @label={{this.label}}
          @scale={{this.scale}}
          @max={{this.axisEnd}}
          @step={{5}}
          @itemHeader='Work item'
          @axisLabel='Estimated days'
          @band={{this.band}}
          @selectedId={{this.selectedId}}
          @onSelect={{this.select}}
          as |bar|
        >
          <span class='kiln-stick-row'><b>{{bar.id}}</b> {{bar.title}}</span>
        </LatticeTimeline>
      </div>
      <Legend @defaulted={{this.hasDefaulted}} />
    </div>
    {{#if @inspector}}
      <ShellInspector @label='Selected work item' @width={{340}} data-test-kiln-stick-inspector>
        <Why @reasons={{this.reasons}} @estimates={{this.estimates}} @planEnds={{this.planEnds}}>
          {{yield this.selectedId to='panel'}}
        </Why>
      </ShellInspector>
    {{else}}
      <aside class='kiln-stick-aside' aria-label='Selected work item'>
        <Why @reasons={{this.reasons}} @estimates={{this.estimates}} @planEnds={{this.planEnds}}>
          {{yield this.selectedId to='panel'}}
        </Why>
      </aside>
    {{/if}}
  </template>
}
