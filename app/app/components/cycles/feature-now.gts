import Component from '@glimmer/component'
import type { TOC } from '@ember/component/template-only'
import { htmlSafe, type SafeString } from '@ember/template'
import { Card } from '@ember-joinery/ember'
import type { CurrentWire, CyclesAnswer } from '@kiln/flags/cycles'
import {
  headlineOf,
  noteOf,
  runBarsOf,
  runsSummaryOf,
  signalsOf,
  stagesOf,
  type RunBar,
  type StageChip,
} from './text.ts'

const is = (a: unknown, b: unknown) => a === b
const heightStyle = (height: number): SafeString => htmlSafe(`block-size: ${height}%`)

/** The stages of the feature, with the stage now. */
const Stages: TOC<{ Args: { flag: string; stages: StageChip[] } }> = <template>
  <ol class='kiln-cycles-stages' aria-label='Stages of {{@flag}}'>
    {{#each @stages as |stage|}}
      <li
        class='kiln-cycles-stage'
        data-state={{stage.state}}
        aria-current={{if (is stage.state 'now') 'step'}}
        data-test-kiln-cycles-stage
      >{{stage.text}}</li>
    {{/each}}
  </ol>
</template>

/** The days to Live in the runs of the prediction, as a histogram. */
const Runs: TOC<{ Args: { bars: RunBar[]; summary: string } }> = <template>
  <figure class='kiln-cycles-runs'>
    <figcaption class='kiln-label'>DAYS TO LIVE IN THE RUNS</figcaption>
    <div class='kiln-cycles-bars' role='img' aria-label={{@summary}} data-test-kiln-cycles-runs>
      {{#each @bars as |bar|}}
        <div
          class='kiln-cycles-bar'
          data-part={{bar.part}}
          title={{bar.title}}
          style={{heightStyle bar.height}}
        ></div>
      {{/each}}
    </div>
    <div class='kiln-cycles-bar-labels' aria-hidden='true'>
      {{#each @bars as |bar|}}
        <span data-part={{bar.part}}>{{bar.label}}</span>
      {{/each}}
    </div>
    <ul class='kiln-cycles-legend' aria-label='Legend of the runs'>
      <li><i class='kiln-cycles-key' data-part='range'></i>P10 to P90</li>
      <li><i class='kiln-cycles-key' data-part='median'></i>Median</li>
      <li><i class='kiln-cycles-key' data-part='outside'></i>Outside the range</li>
    </ul>
  </figure>
</template>

interface CurrentSignature {
  Args: { answer: CyclesAnswer; current: CurrentWire }
}

/** The feature that is in flight: its stages, its signals and its prediction (FR-33, FR-34). */
class CurrentFeature extends Component<CurrentSignature> {
  get stages() {
    return stagesOf(this.args.current)
  }

  get signals(): string[] {
    return signalsOf(this.args.current)
  }

  get headline(): string {
    return headlineOf(this.args.answer, this.args.current)
  }

  get note(): string {
    return noteOf(this.args.answer, this.args.current)
  }

  get runBars() {
    return runBarsOf(this.args.current)
  }

  get runsSummary(): string {
    return runsSummaryOf(this.args.current)
  }

  get runsMeta(): string {
    const { prediction } = this.args.current
    return prediction.ready
      ? `${prediction.runs.toLocaleString('en-US')} runs · ${prediction.neighbours.length} features`
      : ''
  }

  <template>
    <div class='kiln-cycles-now'>
      <Stages @flag={{@current.flag}} @stages={{this.stages}} />
      <p class='kiln-muted kiln-cycles-signals' data-test-kiln-cycles-signals>
        <span>Signals:</span>
        {{#each this.signals as |signal|}}
          <span>{{signal}}</span>
        {{/each}}
      </p>
      <div class='kiln-cycles-predict' data-halted={{if @current.halted 'true' 'false'}}>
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
          <Runs @bars={{this.runBars}} @summary={{this.runsSummary}} />
        {{/if}}
      </div>
    </div>
  </template>
}

/** The feature now, or the words for a team with no feature in flight. */
const FeatureNow: TOC<{ Args: { answer: CyclesAnswer; current: CurrentWire | null } }> = <template>
  <Card as |c|>
    <c.Header>
      <c.Title>
        <h2 class='kiln-cycles-h2'>The feature now:
          {{#if @current}}
            <code class='kiln-cycles-flag' data-test-kiln-cycles-now>{{@current.flag}}</code>
          {{else}}
            none
          {{/if}}
        </h2>
      </c.Title>
    </c.Header>
    <c.Content>
      {{#if @current}}
        <CurrentFeature @answer={{@answer}} @current={{@current}} />
      {{else}}
        <p class='kiln-muted'>No feature is in flight. A feature starts when an issue with its flag
          starts.</p>
      {{/if}}
    </c.Content>
  </Card>
</template>

export default FeatureNow
