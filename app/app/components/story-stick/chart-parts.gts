import type { TOC } from '@ember/component/template-only'
import { Badge, ToggleGroup } from '@ember-joinery/ember'
import { PlaceMode, type StickReasons } from '@kiln/tracker'
import { LANE_CHOICES } from 'kiln/controllers/stick-plan'
import { StickView } from 'kiln/enums'
import { short } from './short.ts'

const MODE_WORDS: Record<string, string> = {
  blockers: 'By blockers only',
  lanes: 'One bar at a time in each lane',
}
const modeWord = (mode: PlaceMode) => MODE_WORDS[mode.value] ?? mode.value

const laneText = (lanes: number) => String(lanes)

/** One of the three times of the selected bar. */
export interface StickEstimate {
  name: string
  value: number
  median: boolean
}

const LanePicker: TOC<{
  Args: { team: string; lanes: number; onLanes: (value: string | string[]) => void }
}> = <template>
  <div class='kiln-stick-choice'>
    <span id='kiln-stick-lanes-label' class='kiln-muted' data-test-kiln-stick-lanes-label>Lanes of
      {{@team}}</span>
    <ToggleGroup
      @type='single'
      @value={{laneText @lanes}}
      @onValueChange={{@onLanes}}
      @size='sm'
      aria-labelledby='kiln-stick-lanes-label'
      class='kiln-segmented'
      as |g|
    >
      {{#each LANE_CHOICES as |lanes|}}
        <g.Item @value={{laneText lanes}}>{{lanes}}</g.Item>
      {{/each}}
    </ToggleGroup>
    <small class='kiln-muted'>Each agent adds a lane.</small>
  </div>
</template>

/** The toolbar of the chart: the mode, the lanes of the main team and the view. */
export const StickTools: TOC<{
  Args: {
    mode: PlaceMode
    lanes: number
    view: StickView
    laneTeam?: string | null | undefined
    onMode: (value: string | string[]) => void
    onLanes: (value: string | string[]) => void
    onView: (value: string | string[]) => void
  }
}> = <template>
  <div class='kiln-stick-tools'>
    <div class='kiln-stick-choice'>
      <span id='kiln-stick-mode-label' class='kiln-muted'>Place the bars</span>
      <ToggleGroup
        @type='single'
        @value={{@mode.value}}
        @onValueChange={{@onMode}}
        @size='sm'
        aria-labelledby='kiln-stick-mode-label'
        class='kiln-segmented'
        as |g|
      >
        {{#each PlaceMode.values as |mode|}}
          <g.Item @value={{mode.value}}>{{modeWord mode}}</g.Item>
        {{/each}}
      </ToggleGroup>
    </div>
    {{#if @laneTeam}}
      <LanePicker @team={{@laneTeam}} @lanes={{@lanes}} @onLanes={{@onLanes}} />
    {{/if}}
    <div class='kiln-stick-choice'>
      <span id='kiln-stick-view-label' class='kiln-muted'>Show</span>
      <ToggleGroup
        @type='single'
        @value={{@view.value}}
        @onValueChange={{@onView}}
        @size='sm'
        aria-labelledby='kiln-stick-view-label'
        class='kiln-segmented'
        as |g|
      >
        {{#each StickView.values as |view|}}
          <g.Item @value={{view.value}}>{{view.label}}</g.Item>
        {{/each}}
      </ToggleGroup>
    </div>
  </div>
</template>

/** The legend of the tones of the stick. */
export const Legend: TOC<{ Args: { defaulted: boolean } }> = <template>
  {{! No Joinery or Lattice part draws a legend. }}
  <ul class='kiln-stick-legend' aria-label='Legend'>
    <li data-test-kiln-stick-key><i class='kiln-key' data-tone='done'></i>Done</li>
    <li data-test-kiln-stick-key><i class='kiln-key' data-tone='review'></i>In review</li>
    <li data-test-kiln-stick-key><i class='kiln-key' data-tone='started'></i>Started</li>
    <li data-test-kiln-stick-key><i class='kiln-key' data-tone='todo'></i>To do</li>
    <li data-test-kiln-stick-key><i class='kiln-key' data-key='critical'></i>Critical path</li>
    <li data-test-kiln-stick-key><i class='kiln-key' data-key='range'></i>Range: optimistic to
      pessimistic</li>
    {{#if @defaulted}}
      <li data-test-kiln-stick-key><i class='kiln-key' data-tone='defaulted'></i>No estimate: the
        team default</li>
    {{/if}}
  </ul>
</template>

const Estimates: TOC<{ Args: { estimates: StickEstimate[] } }> = <template>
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
</template>

/** The title, the state, the estimates and the reasons of a bar. */
const Reasons: TOC<{ Args: { reasons: StickReasons; estimates: StickEstimate[] } }> = <template>
  <h2 id='kiln-stick-why-title' data-test-kiln-stick-name>{{@reasons.name}}</h2>
  <Badge
    @variant='outline'
    class='kiln-stick-state'
    data-test-kiln-stick-state
  >{{@reasons.state}}</Badge>
  {{#if @estimates.length}}
    <Estimates @estimates={{@estimates}} />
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
</template>

interface WhySignature {
  Args: {
    reasons: StickReasons | null
    estimates: StickEstimate[]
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
export const Why: TOC<WhySignature> = <template>
  <div class='kiln-stick-why' aria-live='polite' data-test-kiln-stick-why>
    <div class='kiln-inspector-head'>
      <span class='kiln-stick-why-key' data-test-kiln-stick-place>{{#if @reasons}}{{@reasons.id}}
          ·
          {{@reasons.lane}}{{else}}Work item{{/if}}</span>
    </div>
    <div class='kiln-inspector-body kiln-stick-why-body'>
      {{#if @reasons}}
        <Reasons @reasons={{@reasons}} @estimates={{@estimates}} />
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
