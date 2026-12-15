import Component from '@glimmer/component'
import type { TOC } from '@ember/component/template-only'
import { htmlSafe, type SafeString } from '@ember/template'
import { Alert, Badge, Card, Empty, Progress, Spinner } from '@ember-joinery/ember'
import InsightsTabs from 'kiln/components/insights-tabs'
import { LatticeGrid } from '@ember-lattice/ember'
import type { CurrentWire, CycleRow, CyclesAnswer } from '@kiln/flags/cycles'
import { CyclesState } from '@kiln/flags/cycles-load'
import {
  axisOf,
  chartSummaryOf,
  checkNote,
  checkOf,
  coverageOf,
  headlineOf,
  likeNoteOf,
  metricsOf,
  noFlagOf,
  noteOf,
  partsOf,
  runBarsOf,
  runsSummaryOf,
  signalsOf,
  sourceWord,
  stagesOf,
  tenth,
  type ChartPart,
} from './text.ts'

export interface CyclesSignature {
  Args: {
    state: CyclesState
    answer: CyclesAnswer | null
    error?: string | null
  }
}

const is = (a: unknown, b: unknown) => a === b
const rowId = (row: CycleRow) => row.flag
const flagOf = (row: CycleRow) => row.flag
const sourceOf = (row: CycleRow) => sourceWord(row.source)
const likelyDaysOf = (row: CycleRow) => String(row.likelyDays)
const haltsOf = (row: CycleRow) => (row.halts === null ? 'n/a' : String(row.halts))
const rolloutOf = (row: CycleRow) => tenth(row.rollout ?? 0)
const liveOf = (row: CycleRow) => tenth(row.total ?? 0)
const totalOf = (row: CycleRow) => `${tenth(row.total ?? 0)} d`
const percentOf = (share: number) => Math.round(share * 100)
const heightStyle = (height: number): SafeString => htmlSafe(`block-size: ${height}%`)
// A mark (a step, a halt, the deploy) has no width: its size comes from the CSS of its kind.
const partStyle = (part: ChartPart): SafeString =>
  htmlSafe(
    part.width > 0
      ? `inset-inline-start: ${part.left}%; inline-size: ${part.width}%`
      : `inset-inline-start: ${part.left}%`,
  )
const leftStyle = (left: number): SafeString => htmlSafe(`inset-inline-start: ${left}%`)

/**
 * The source chip of a feature. The Badge of Joinery gives the chip; the tone says the source:
 * amber for Benchdog, plain for a read-only source, dashed for no flag.
 */
const SourceChip: TOC<{ Args: { source: string } }> = <template>
  <Badge @variant='outline' class='kiln-cycles-source' data-source={{@source}}>{{sourceWord
      @source
    }}</Badge>
</template>

/**
 * The feature cycles of a team (Kiln Tracker WI-32, FR-32 to FR-36), the InsightsCycles board:
 * the four delivery metrics, the feature now with its prediction, the check of the predictions,
 * the 10 Live features most like the feature now, and the cycles of the last 12 features.
 */
export default class Cycles extends Component<CyclesSignature> {
  get answer(): CyclesAnswer | null {
    return this.args.answer
  }

  get current(): CurrentWire | null {
    return this.answer?.current ?? null
  }

  get scope(): string {
    return this.answer ? `Team ${this.answer.team} · the last ${this.answer.weeks} weeks` : ''
  }

  get metrics() {
    return this.answer ? metricsOf(this.answer) : []
  }

  get coverage(): string {
    return this.answer ? coverageOf(this.answer) : ''
  }

  get stages() {
    return this.current ? stagesOf(this.current) : []
  }

  get signals(): string[] {
    return this.current ? signalsOf(this.current) : []
  }

  get headline(): string {
    return this.answer && this.current ? headlineOf(this.answer, this.current) : ''
  }

  get note(): string {
    return this.answer && this.current ? noteOf(this.answer, this.current) : ''
  }

  get runBars() {
    return this.current ? runBarsOf(this.current) : []
  }

  get runsSummary(): string {
    return this.current ? runsSummaryOf(this.current) : ''
  }

  get runsMeta(): string {
    const prediction = this.current?.prediction
    return prediction?.ready
      ? `${prediction.runs.toLocaleString('en-US')} runs · ${prediction.neighbours.length} features`
      : ''
  }

  get like(): CycleRow[] {
    return this.current?.prediction.neighbours ?? []
  }

  get likeNote(): string {
    return likeNoteOf(this.like)
  }

  get check(): string {
    return this.answer ? checkOf(this.answer) : ''
  }

  get checked(): boolean {
    return (this.answer?.check.count ?? 0) > 0
  }

  get checkPercent(): number {
    return percentOf(this.answer?.check.rate ?? 0)
  }

  get axis(): number {
    return axisOf(this.answer?.cycles ?? [])
  }

  get ticks(): { label: string; style: SafeString }[] {
    const axis = this.axis
    const step = axis <= 20 ? 2 : 5
    return Array.from({ length: Math.floor(axis / step) + 1 }, (_, i) => ({
      label: `${i * step} d`,
      style: leftStyle(((i * step) / axis) * 100),
    }))
  }

  get rows() {
    const axis = this.axis
    return (this.answer?.cycles ?? []).map(row => ({
      row,
      parts: partsOf(row, axis),
      totalStyle: leftStyle(((row.total ?? 0) / axis) * 100),
    }))
  }

  get chartSummary(): string {
    return this.answer ? chartSummaryOf(this.answer) : ''
  }

  get noFlag() {
    return this.answer ? noFlagOf(this.answer) : null
  }

  <template>
    <section class='kiln-cycles' data-test-kiln-cycles>
      {{#if this.answer}}
        <header class='kiln-cycles-head'>
          <div class='kiln-cycles-title'>
            <span class='kiln-muted' data-test-kiln-cycles-scope>{{this.scope}}</span>
          </div>
          <InsightsTabs @current='cycles' />
          <h2 class='kiln-sr-only'>Feature cycles</h2>
          <p class='kiln-muted kiln-cycles-lead'>
            Benchdog gives each step of a rollout, each halt and the Live event. A read-only flag
            source, such as Waffle, gives the steps only, and reports no halts. For a feature with
            no flag, GitHub deployments give the Live event. Kiln measures each feature from its
            first start to Live. It predicts the next feature from the past features most like it.
          </p>
        </header>

        <section class='kiln-cycles-metrics' aria-label='Feature cycles at a glance'>
          {{#each this.metrics as |metric index|}}
            <Card class='kiln-cycles-metric' data-test-kiln-cycles-metric>
              <span class='kiln-label'>{{metric.label}}</span>
              <span class='kiln-cycles-value'>{{metric.value}}</span>
              <span class='kiln-muted kiln-cycles-small'>{{metric.detail}}</span>
              {{#if (is index 2)}}
                <span
                  class='kiln-muted kiln-cycles-small kiln-cycles-coverage'
                  data-test-kiln-cycles-coverage
                >{{this.coverage}}</span>
              {{/if}}
            </Card>
          {{/each}}
        </section>

        <div class='kiln-cycles-columns'>
          <div class='kiln-cycles-column'>
            <Card as |c|>
              <c.Header>
                <c.Title>
                  <h2 class='kiln-cycles-h2'>The feature now:
                    {{#if this.current}}
                      <code
                        class='kiln-cycles-flag'
                        data-test-kiln-cycles-now
                      >{{this.current.flag}}</code>
                    {{else}}
                      none
                    {{/if}}
                  </h2>
                </c.Title>
              </c.Header>
              <c.Content>
                {{#if this.current}}
                  <div class='kiln-cycles-now'>
                    <ol class='kiln-cycles-stages' aria-label='Stages of {{this.current.flag}}'>
                      {{#each this.stages as |stage|}}
                        <li
                          class='kiln-cycles-stage'
                          data-state={{stage.state}}
                          aria-current={{if (is stage.state 'now') 'step'}}
                          data-test-kiln-cycles-stage
                        >{{stage.text}}</li>
                      {{/each}}
                    </ol>
                    <p class='kiln-muted kiln-cycles-signals' data-test-kiln-cycles-signals>
                      <span>Signals:</span>
                      {{#each this.signals as |signal|}}
                        <span>{{signal}}</span>
                      {{/each}}
                    </p>
                    <div
                      class='kiln-cycles-predict'
                      data-halted={{if this.current.halted 'true' 'false'}}
                    >
                      <div class='kiln-cycles-predict-head'>
                        <p class='kiln-cycles-headline' data-test-kiln-cycles-headline>
                          {{this.headline}}
                        </p>
                        {{#if this.runsMeta}}
                          <span class='kiln-muted kiln-cycles-mono'>{{this.runsMeta}}</span>
                        {{/if}}
                      </div>
                      {{#if this.note}}
                        <p class='kiln-cycles-note' data-test-kiln-cycles-note>{{this.note}}</p>
                      {{/if}}
                      {{#if this.runBars.length}}
                        {{! A histogram: no Joinery or Lattice part draws one, so the bars are
                          plain markup with a summary for screen readers. }}
                        <figure class='kiln-cycles-runs'>
                          <figcaption class='kiln-label'>DAYS TO LIVE IN THE RUNS</figcaption>
                          <div
                            class='kiln-cycles-bars'
                            role='img'
                            aria-label={{this.runsSummary}}
                            data-test-kiln-cycles-runs
                          >
                            {{#each this.runBars as |bar|}}
                              <div
                                class='kiln-cycles-bar'
                                data-part={{bar.part}}
                                title={{bar.title}}
                                style={{heightStyle bar.height}}
                              ></div>
                            {{/each}}
                          </div>
                          <div class='kiln-cycles-bar-labels' aria-hidden='true'>
                            {{#each this.runBars as |bar|}}
                              <span data-part={{bar.part}}>{{bar.label}}</span>
                            {{/each}}
                          </div>
                          <ul class='kiln-cycles-legend' aria-label='Legend of the runs'>
                            <li><i class='kiln-cycles-key' data-part='range'></i>P10 to P90</li>
                            <li><i class='kiln-cycles-key' data-part='median'></i>Median</li>
                            <li><i class='kiln-cycles-key' data-part='outside'></i>Outside the range</li>
                          </ul>
                        </figure>
                      {{/if}}
                    </div>
                  </div>
                {{else}}
                  <p class='kiln-muted'>No feature is in flight. A feature starts when an issue with
                    its flag starts.</p>
                {{/if}}
              </c.Content>
            </Card>

            <Card as |c|>
              <c.Header>
                <c.Title><h2 class='kiln-cycles-h2'>The check of the predictions</h2></c.Title>
              </c.Header>
              <c.Content class='kiln-cycles-check'>
                <p data-test-kiln-cycles-check>{{this.check}}</p>
                {{#if this.checked}}
                  <div class='kiln-cycles-target'>
                    <Progress
                      @value={{this.checkPercent}}
                      aria-label='Predictions inside the range, against a target of 80%'
                    />
                    {{! The target mark: Progress of Joinery has no mark. }}
                    <span class='kiln-cycles-target-mark' aria-hidden='true'></span>
                    <span class='kiln-muted kiln-cycles-small kiln-cycles-target-word'>Target 80%</span>
                  </div>
                  <p class='kiln-muted kiln-cycles-small'>{{checkNote}}</p>
                {{/if}}
              </c.Content>
            </Card>
          </div>

          <Card class='kiln-cycles-column' as |c|>
            <c.Header>
              <c.Title><h2 class='kiln-cycles-h2'>The 10 Live features most like it</h2></c.Title>
              {{#if this.like.length}}
                <c.Description data-test-kiln-cycles-like-note>{{this.likeNote}}</c.Description>
              {{/if}}
            </c.Header>
            <c.Content>
              {{#if this.like.length}}
                <div class='kiln-cycles-grid'>
                  <LatticeGrid
                    @data={{this.like}}
                    @getRowId={{rowId}}
                    @label='The 10 Live features most like it'
                    as |g|
                  >
                    <g.Column @id='flag' @label='Flag' @size={{150}} @value={{flagOf}}>
                      <:cell as |cell|><code class='kiln-cycles-flag'>{{flagOf
                            cell.data
                          }}</code></:cell>
                    </g.Column>
                    <g.Column @id='source' @label='Source' @size={{120}} @value={{sourceOf}}>
                      <:cell as |cell|><SourceChip @source={{cell.data.source}} /></:cell>
                    </g.Column>
                    <g.Column
                      @id='likely'
                      @label='Likely days'
                      @size={{88}}
                      @value={{likelyDaysOf}}
                    />
                    <g.Column @id='halts' @label='Halts' @size={{64}} @value={{haltsOf}} />
                    <g.Column
                      @id='rollout'
                      @label='Rollout, days'
                      @size={{112}}
                      @value={{rolloutOf}}
                    />
                    <g.Column
                      @id='live'
                      @label='Start to Live, days'
                      @size={{140}}
                      @value={{liveOf}}
                    />
                  </LatticeGrid>
                </div>
              {{/if}}
              <p class='kiln-muted kiln-cycles-small'>Kiln compares the likely days, the spread, the
                issues, the teams, the guards and the approval. From the first step, it also
                compares the halts. A source that reports no halts shows n/a.</p>
            </c.Content>
          </Card>
        </div>

        <Card as |c|>
          <c.Header>
            <c.Title><h2 class='kiln-cycles-h2'>Cycles of the last 12 features</h2></c.Title>
          </c.Header>
          <c.Content class='kiln-cycles-cycles'>
            {{! The chart of the cycles: each bar has four stages and the marks of the steps and
              the halts. LatticeTimeline draws one bar for each item, with no stages and no marks,
              so the chart is plain markup with a summary for screen readers. }}
            {{! A narrow centre scrolls the chart to the side: the keyboard can scroll it too. }}
            <div
              class='kiln-cycles-scroll'
              role='region'
              aria-label='The chart of the cycles'
              tabindex='0'
            >
              <div
                class='kiln-cycles-chart'
                role='img'
                aria-label={{this.chartSummary}}
                data-test-kiln-cycles-chart
              >
                <div class='kiln-cycles-ticks' aria-hidden='true'>
                  <span></span>
                  <div class='kiln-cycles-axis'>
                    {{#each this.ticks as |tick|}}
                      <span style={{tick.style}}>{{tick.label}}</span>
                    {{/each}}
                  </div>
                </div>
                {{#each this.rows as |item|}}
                  <div class='kiln-cycles-row' data-test-kiln-cycles-row>
                    <span class='kiln-cycles-row-name'>
                      <code class='kiln-cycles-flag'>{{item.row.flag}}</code>
                      <SourceChip @source={{item.row.source}} />
                      <span class='kiln-muted kiln-cycles-small'>{{item.row.likelyDays}} d</span>
                    </span>
                    <div class='kiln-cycles-track'>
                      {{#each item.parts as |part|}}
                        <i
                          class='kiln-cycles-part'
                          data-kind={{part.kind}}
                          style={{partStyle part}}
                        ></i>
                      {{/each}}
                      <span class='kiln-muted kiln-cycles-total' style={{item.totalStyle}}>{{totalOf
                          item.row
                        }}</span>
                    </div>
                  </div>
                {{/each}}
              </div>
            </div>
            <ul class='kiln-cycles-legend' aria-label='Legend of the cycles'>
              <li><i class='kiln-cycles-key' data-kind='build'></i>Build</li>
              <li><i class='kiln-cycles-key' data-kind='wait'></i>Wait</li>
              <li><i class='kiln-cycles-key' data-kind='rollout'></i>Rollout</li>
              <li><i class='kiln-cycles-key' data-kind='bake'></i>Bake</li>
              <li><i class='kiln-cycles-key' data-kind='step'></i>A step of the rollout</li>
              <li><i class='kiln-cycles-key' data-kind='halt'></i>A halt (Benchdog only)</li>
              <li><i class='kiln-cycles-key' data-kind='deploy'></i>Live at the deploy (no flag)</li>
            </ul>
            {{#if this.noFlag}}
              <div class='kiln-cycles-no-flag' data-test-kiln-cycles-no-flag>
                <span><code class='kiln-cycles-flag'>{{this.noFlag.flag}}</code>
                  has no flag. Its stages:</span>
                <ol
                  class='kiln-cycles-stages'
                  aria-label='Stages of {{this.noFlag.flag}}, a feature with no flag'
                >
                  {{#each this.noFlag.stages as |stage|}}
                    <li class='kiln-cycles-stage' data-state='done'>{{stage}}</li>
                  {{/each}}
                </ol>
                <span class='kiln-muted'>Rollout 0 days, bake 0 days.</span>
              </div>
            {{/if}}
            <p class='kiln-muted kiln-cycles-small'>Each bar starts at the first start of the
              feature. Kiln reads the steps and the halts from the audit log of Benchdog. It polls a
              read-only source every 5 minutes for its steps. It reads the merges from GitHub.</p>
          </c.Content>
        </Card>
      {{else if (is @state CyclesState.Loading)}}
        <Spinner aria-label='Kiln reads the feature cycles' />
      {{else if (is @state CyclesState.NoTeam)}}
        <Empty class='kiln-empty' as |e|>
          <e.Header>
            <e.Title data-test-kiln-cycles-empty>No team</e.Title>
            <e.Description>The feature cycles are the cycles of a team. Ask an owner to add your
              GitHub login to a team.</e.Description>
          </e.Header>
        </Empty>
      {{else if (is @state CyclesState.NoServer)}}
        <Empty class='kiln-empty' as |e|>
          <e.Header>
            <e.Title data-test-kiln-cycles-empty>Kiln has no server</e.Title>
            <e.Description>The feature cycles come from the Kiln server. This build has no Kiln
              server.</e.Description>
          </e.Header>
        </Empty>
      {{else if (is @state CyclesState.Failed)}}
        <Empty class='kiln-empty' as |e|>
          <e.Header>
            <e.Title data-test-kiln-cycles-empty>Kiln cannot show the feature cycles</e.Title>
            <e.Description>Open Insights again later.</e.Description>
          </e.Header>
        </Empty>
        {{#if @error}}
          <Alert @variant='destructive' class='kiln-error' as |alert|>
            <alert.Description>{{@error}}</alert.Description>
          </Alert>
        {{/if}}
      {{/if}}
    </section>
  </template>
}
