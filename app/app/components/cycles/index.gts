import Component from '@glimmer/component'
import { Alert, Spinner } from '@ember-joinery/ember'
import type { CurrentWire, CycleRow, CyclesAnswer } from '@kiln/flags/cycles'
import { CyclesState } from '@kiln/flags/cycles-load'
import { coverageOf, metricsOf } from './text.ts'
import FeatureNow from './feature-now.gts'
import LastCycles from './last-cycles.gts'
import { Check, CyclesEmpty, emptyOf, Head, LikeIt, Metrics } from './sections.gts'

export interface CyclesSignature {
  Args: {
    state: CyclesState
    answer: CyclesAnswer | null
    error?: string | null
  }
}

const is = (a: unknown, b: unknown) => a === b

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

  get like(): CycleRow[] {
    return this.current?.prediction.neighbours ?? []
  }

  /** The error of a read that failed. An answer from before stays on the page with no error. */
  get failure(): string | null {
    return !this.answer && this.args.state === CyclesState.Failed ? (this.args.error ?? null) : null
  }

  <template>
    <section class='kiln-cycles' data-test-kiln-cycles>
      {{#if this.answer}}
        <Head @scope={{this.scope}} />

        <Metrics @metrics={{this.metrics}} @coverage={{this.coverage}} />

        <div class='kiln-cycles-columns'>
          <div class='kiln-cycles-column'>
            <FeatureNow @answer={{this.answer}} @current={{this.current}} />

            <Check @answer={{this.answer}} />
          </div>

          <LikeIt @rows={{this.like}} />
        </div>

        <LastCycles @answer={{this.answer}} />
      {{else if (is @state CyclesState.Loading)}}
        <Spinner aria-label='Kiln reads the feature cycles' />
      {{else if (emptyOf @state)}}
        <CyclesEmpty @state={{@state}} />
      {{/if}}
      {{#if this.failure}}
        <Alert @variant='destructive' class='kiln-error' as |alert|>
          <alert.Description>{{this.failure}}</alert.Description>
        </Alert>
      {{/if}}
    </section>
  </template>
}
