import Component from '@glimmer/component'
import { cached, tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { htmlSafe, type SafeString } from '@ember/template'
import type { TOC } from '@ember/component/template-only'
import { Alert, Badge, ToggleGroup } from '@ember-joinery/ember'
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
import { short } from './short.ts'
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

const MODE_WORDS: Record<string, string> = {
  blockers: 'By blockers only',
  lanes: 'One bar at a time in each lane',
}
const modeWord = (mode: PlaceMode) => MODE_WORDS[mode.value] ?? mode.value

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** A line of the stats with its numbers in bold, as the board has it: "Span <b>30 to 53</b> …". */
export const emphasize = (text: string): SafeString =>
  htmlSafe(escape(text).replace(/\d[\d,.]*(?: to \d[\d,.]*)?/g, '<b>$&</b>'))
const laneText = (lanes: number) => String(lanes)

interface WhySignature {
  Args: {
    reasons: StickReasons | null
    estimates: Array<{ name: string; value: number; median: boolean }>
    planEnds: string
  }
  Blocks: { default: [] }
}

const LIST = (ids: readonly string[]) => (ids.length > 0 ? ids.join(', ') : 'None')

/**
 * The panel of the selected bar (board Stick): its key and lane, its title and state, the three
 * estimates, why it starts there, what blocks it, and where the plan ends. It is the inspector of
 * the page of the story stick, and a block of the Plan page.
 */
const Why: TOC<WhySignature> = <template>
  <div class='kiln-stick-why' aria-live='polite' data-test-kiln-stick-why>
    <div class='kiln-inspector-head'>
      <span class='kiln-stick-why-key' data-test-kiln-stick-place>{{#if @reasons}}{{@reasons.id}}
          ·
          {{@reasons.lane}}{{else}}Work item{{/if}}</span>
    </div>
    <div class='kiln-inspector-body kiln-stick-why-body'>
      {{#if @reasons}}
        <h2 id='kiln-stick-why-title' data-test-kiln-stick-name>{{@reasons.name}}</h2>
        <Badge
          @variant='outline'
          class='kiln-stick-state'
          data-test-kiln-stick-state
        >{{@reasons.state}}</Badge>
        {{#if @estimates.length}}
          {{! Three small tiles: a Joinery Card has a header and a body, too much here. }}
          <ul class='kiln-stick-estimates kiln-inspector-card' aria-label='Estimates in days'>
            {{#each @estimates as |estimate|}}
              <li
                class='kiln-stick-estimate'
                data-median={{if estimate.median 'true'}}
                data-test-kiln-stick-estimate
              ><b>{{short estimate.value}}</b>
                <span class='kiln-muted'>{{estimate.name}}</span></li>
            {{/each}}
          </ul>
        {{/if}}
        {{#each @reasons.lines as |line|}}
          <p class='kiln-stick-line' data-test-kiln-stick-line>{{line}}</p>
        {{/each}}
        <dl class='kiln-inspector-dl kiln-stick-links'>
          <dt>Blocked by</dt>
          <dd data-test-kiln-stick-blocked-by>{{LIST @reasons.blockedBy}}</dd>
          <dt>Blocks</dt>
          <dd data-test-kiln-stick-blocks>{{LIST @reasons.blocks}}</dd>
        </dl>
        {{yield}}
      {{else}}
        <h2 id='kiln-stick-why-title' data-test-kiln-stick-name>Select a bar</h2>
        <p class='kiln-stick-line'>
          Click a bar, or move to it with the arrow keys and press Enter. The panel gives its three
          estimates, why it starts there, and how often it sets the span.
        </p>
      {{/if}}
      <section class='kiln-inspector-card'>
        <h3 class='kiln-inspector-title'>The plan ends</h3>
        <p class='kiln-inspector-text' data-test-kiln-stick-plan-ends>{{@planEnds}}</p>
      </section>
    </div>
  </div>
</template>

/**
 * The chart of the story stick (Kiln Tracker FR-7 and FR-16): its items on an axis of days.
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
  get estimates(): Array<{ name: string; value: number; median: boolean }> {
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
    <div class='kiln-stick-tools'>
      <div class='kiln-stick-choice'>
        <span id='kiln-stick-mode-label' class='kiln-muted'>Place the bars</span>
        <ToggleGroup
          @type='single'
          @value={{@mode.value}}
          @onValueChange={{this.changeMode}}
          @size='sm'
          aria-labelledby='kiln-stick-mode-label'
          class='kiln-segmented'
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
            @size='sm'
            aria-labelledby='kiln-stick-lanes-label'
            class='kiln-segmented'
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
          @size='sm'
          aria-labelledby='kiln-stick-view-label'
          class='kiln-segmented'
          as |g|
        >
          {{#each this.views as |view|}}
            <g.Item @value={{view.value}}>{{view.label}}</g.Item>
          {{/each}}
        </ToggleGroup>
      </div>
    </div>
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
      {{! The legend of the tones of the stick. No Joinery or Lattice part draws a legend. }}
      <ul class='kiln-stick-legend' aria-label='Legend'>
        <li data-test-kiln-stick-key><i class='kiln-key' data-tone='done'></i>Done</li>
        <li data-test-kiln-stick-key><i class='kiln-key' data-tone='review'></i>In review</li>
        <li data-test-kiln-stick-key><i class='kiln-key' data-tone='started'></i>Started</li>
        <li data-test-kiln-stick-key><i class='kiln-key' data-tone='todo'></i>To do</li>
        <li data-test-kiln-stick-key><i class='kiln-key' data-key='critical'></i>Critical path</li>
        <li data-test-kiln-stick-key><i class='kiln-key' data-key='range'></i>Range: optimistic to
          pessimistic</li>
        {{#if this.hasDefaulted}}
          <li data-test-kiln-stick-key><i class='kiln-key' data-tone='defaulted'></i>No estimate:
            the team default</li>
        {{/if}}
      </ul>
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
