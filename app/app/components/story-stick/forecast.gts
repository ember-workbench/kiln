import Component from '@glimmer/component'
import { cached } from '@glimmer/tracking'
import { service } from '@ember/service'
import { htmlSafe, type SafeString } from '@ember/template'
import { Card, Progress } from '@ember-joinery/ember'
import {
  DEFAULT_RUNS,
  RANGE_TARGET,
  describeDuration,
  formatPoints,
  sayDuration,
  type Outlook,
  type RangeTally,
  type SpanRange,
  type StickItem,
  type StickRequest,
  type TeamHistory,
} from '@kiln/tracker'
import type StickRangeService from 'kiln/services/stick-range'

export interface StickForecastSignature {
  Args: {
    /** The request of the stick: the same items, mode and lanes. */
    request: StickRequest
    history: TeamHistory
    tally: RangeTally
    /** The key of the team, for example HAR. */
    team: string
    /**
     * The flag tracker.forecast (Tracker WI-23): with it off, the panel shows only where the plan
     * ends in points, with no time and no range check.
     */
    inTime: boolean
  }
}

interface Bar {
  style: SafeString
  outside: boolean
  tip: string
}

interface Mark {
  style: SafeString
  label: string
}

const RUNS = DEFAULT_RUNS.toLocaleString('en-US')
const tenth = (value: number) => String(Math.round(value * 10) / 10)
const percent = (share: number) => `${Math.round(share * 100)}%`
const MODE_WORDS: Record<string, string> = {
  blockers: 'by blockers only',
  lanes: 'one bar at a time in each lane',
}

/**
 * The forecast panel of the Plan board (Kiln Tracker FR-6, FR-24 and FR-25): when what is left
 * lands, how the team builds and ships, where the plan ends in the runs, the chance to land by
 * each count of weeks, and the check of the ranges. The Web Worker gives the outlook. Lengths
 * of time only: no date shows (DEC-3).
 */
export default class StickForecast extends Component<StickForecastSignature> {
  @service('stick-range') declare stickRange: StickRangeService

  @cached
  get outlook(): Outlook | null {
    return this.stickRange.outlook({ ...this.args.request, history: this.args.history })
  }

  get headline(): string {
    const forecast = this.outlook?.forecast
    if (!forecast) return 'The forecast runs.'
    if (!forecast.ready)
      return `Kiln gives a forecast after ${forecast.need} Live issues of ${this.args.team}. ${this.args.team} has ${forecast.live}.`
    return `What is left ${sayDuration(describeDuration(forecast.days))}.`
  }

  get method(): string {
    const { history, team, request } = this.args
    const mode = MODE_WORDS[request.mode] ?? request.mode
    const runs = `${RUNS} seeded runs of the ranges, ${mode}.`
    if (history.live === 0) return runs
    const { perPoint, ship } = history
    return (
      `${runs} Build time ${tenth(perPoint.min)} to ${tenth(perPoint.max)} days for each point, ` +
      `most likely ${tenth(perPoint.median)}, from ${history.live} Live issues of ${team}. ` +
      `Ship time from merge to Live ${tenth(ship.min) === tenth(ship.max) ? tenth(ship.min) : `${tenth(ship.min)} to ${tenth(ship.max)}`} days.`
    )
  }

  get calibration(): string {
    const { tally, team } = this.args
    if (tally.count === 0)
      return 'No Live issue yet. The check of the ranges starts with the first one.'
    const then =
      tally.rate < RANGE_TARGET
        ? 'so the range hints get wider'
        : 'so the range hints stay as they are'
    return (
      `${tally.inside} of ${tally.count} Live issues of ${team} landed inside their range ` +
      `(${percent(tally.rate)}). The target is ${percent(RANGE_TARGET)}, ${then}.`
    )
  }

  get range(): SpanRange | null {
    return this.outlook?.range ?? null
  }

  get histogramLabel(): string {
    const range = this.range
    const ends = this.outlook?.ends ?? []
    if (!range || ends.length === 0) return 'The runs of the plan end come next.'
    return (
      `Histogram of the end of the plan in ${RUNS} runs. 10% of the runs end before ` +
      `${formatPoints(range.p10)} points, half before ${formatPoints(range.p50)}, and 10% after ` +
      `${formatPoints(range.p90)}. The runs go from ${formatPoints(ends[0]!.from)} to ` +
      `${formatPoints(ends.at(-1)!.to)} points.`
    )
  }

  get width(): string {
    const ends = this.outlook?.ends ?? []
    const first = ends[0]
    return first ? `one bar for each ${tenth(first.to - first.from)} points` : ''
  }

  @cached
  get bars(): Bar[] {
    const ends = this.outlook?.ends ?? []
    const range = this.range
    const most = Math.max(1, ...ends.map(bin => bin.runs))
    return ends.map(bin => ({
      style: htmlSafe(`block-size: ${Math.round((bin.runs / most) * 100)}%`),
      outside: range !== null && (bin.to <= range.p10 || bin.from >= range.p90),
      tip: `${bin.runs} runs end from ${tenth(bin.from)} to ${tenth(bin.to)} points`,
    }))
  }

  @cached
  get marks(): Mark[] {
    const ends = this.outlook?.ends ?? []
    const range = this.range
    if (!range || ends.length === 0) return []
    const lo = ends[0]!.from
    const span = Math.max(ends.at(-1)!.to - lo, 1)
    const at = (value: number) => htmlSafe(`inset-inline-start: ${((value - lo) / span) * 100}%`)
    return [
      { style: at(range.p10), label: `P10 ${formatPoints(range.p10)}` },
      { style: at(range.p50), label: `median ${formatPoints(range.p50)}` },
      { style: at(range.p90), label: `P90 ${formatPoints(range.p90)}` },
    ]
  }

  get chances(): { label: string; value: string; percent: number }[] {
    const forecast = this.outlook?.forecast
    if (!forecast?.ready) return []
    return forecast.chances.map(chance => ({
      label: chance.weeks === 1 ? '1 week' : `${chance.weeks} weeks`,
      value: percent(chance.share),
      percent: Math.round(chance.share * 100),
    }))
  }

  /** The open item that sets the span in the most runs, and what a smaller range does. */
  get critical(): string | null {
    const share = this.range?.share ?? {}
    const open = this.args.request.items.filter(
      (item: StickItem) => item.state !== 'done' && item.estimate?.max != null,
    )
    // The most runs first; on a tie, the widest range, because a smaller range helps most there.
    const weight = (item: StickItem) => [
      share[item.id] ?? 0,
      (item.estimate?.max ?? 0) - (item.estimate?.min ?? 0),
    ]
    const top = open.reduce<StickItem | null>((best, item) => {
      if (!best) return (share[item.id] ?? 0) > 0 ? item : null
      const [a, b] = [weight(item), weight(best)]
      return a[0]! > b[0]! || (a[0] === b[0] && a[1]! > b[1]!) ? item : best
    }, null)
    if (!top?.estimate) return null
    const { min, max } = top.estimate
    return (
      `${top.id} sets the span in ${percent(share[top.id] ?? 0)} of the runs: its range is ` +
      `${min} to ${max} points. A smaller range for ${top.id} makes the forecast shorter.`
    )
  }

  <template>
    <section
      class='kiln-forecast'
      aria-labelledby='kiln-forecast-title'
      data-outlook={{if this.outlook 'ready' 'running'}}
      data-test-kiln-forecast
    >
      <div class='kiln-forecast-head'>
        <h2 id='kiln-forecast-title' class='kiln-section-title'>Forecast</h2>
        {{#if @inTime}}
          <span class='kiln-muted'>Lengths of time, not dates. The forecast runs again on each
            change to the plan.</span>
        {{else}}
          <span class='kiln-muted' data-test-kiln-forecast-off>Where the plan ends, in points only.
            The forecast in time is off for this account.</span>
        {{/if}}
      </div>
      {{#if @inTime}}
        <Card class='kiln-forecast-card' as |card|>
          <card.Content class='kiln-forecast-words'>
            <p class='kiln-forecast-headline' data-test-kiln-forecast-line>{{this.headline}}</p>
            <p class='kiln-muted' data-test-kiln-forecast-line>{{this.method}}</p>
            <p data-test-kiln-forecast-line>{{this.calibration}}</p>
          </card.Content>
        </Card>
      {{/if}}
      <div class='kiln-forecast-grid'>
        <Card class='kiln-forecast-card' as |card|>
          <card.Content>
            {{! A histogram of markup, as the Plan board draws it: no Joinery or Lattice part draws one. }}
            <figure class='kiln-forecast-figure'>
              <figcaption class='kiln-forecast-caption'>
                <span class='kiln-label'>Where the plan ends in {{RUNS}} runs</span>
                <span class='kiln-muted'>Points of difficulty · {{this.width}}</span>
              </figcaption>
              <div
                class='kiln-forecast-bins'
                role='img'
                aria-label={{this.histogramLabel}}
                data-test-kiln-forecast-histogram
              >
                {{#each this.bars as |bar|}}
                  <span
                    class='kiln-forecast-bin'
                    data-outside={{if bar.outside 'true' 'false'}}
                    style={{bar.style}}
                    title={{bar.tip}}
                  ></span>
                {{/each}}
                {{#each this.marks as |mark|}}
                  <span class='kiln-forecast-mark' style={{mark.style}} aria-hidden='true'>
                    <span>{{mark.label}}</span>
                  </span>
                {{/each}}
              </div>
              <p class='kiln-muted kiln-forecast-note'>The runs draw each item from its range and
                add the build of the lane. Light bars are outside P10 to P90.</p>
            </figure>
          </card.Content>
        </Card>
        {{#if @inTime}}
          <Card class='kiln-forecast-card' as |card|>
            <card.Content class='kiln-forecast-chances'>
              <span class='kiln-label' id='kiln-forecast-chance-title'>Chance to land</span>
              <ul aria-labelledby='kiln-forecast-chance-title'>
                {{#each this.chances as |chance|}}
                  <li data-test-kiln-forecast-chance>
                    <span>{{chance.label}}</span>
                    <Progress
                      @value={{chance.percent}}
                      aria-label='Chance to land in {{chance.label}}'
                    />
                    <span class='kiln-forecast-value'>{{chance.value}}</span>
                  </li>
                {{else}}
                  <li class='kiln-muted'>No chance shows before the forecast.</li>
                {{/each}}
              </ul>
              {{#if this.critical}}
                <p data-test-kiln-forecast-critical>{{this.critical}}</p>
              {{/if}}
            </card.Content>
          </Card>
        {{/if}}
      </div>
    </section>
  </template>
}
