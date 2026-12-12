import Component from '@glimmer/component'
import { cached } from '@glimmer/tracking'
import { service } from '@ember/service'
import { htmlSafe, type SafeString } from '@ember/template'
import { Card, Progress } from '@ember-joinery/ember'
import type { PlanWorkItem } from '@kiln/stacks'
import {
  BIN_POINTS,
  DEFAULT_RUNS,
  chanceWithin,
  describeDuration,
  forecast,
  formatPoints,
  mainTeamOf,
  PlaceMode,
  planItems,
  sayDuration,
  sayRangeCheck,
  spanDriver,
  TEAM_DEFAULT_ESTIMATE,
  type Forecast,
  type SpanRange,
  type StickRequest,
} from '@kiln/tracker'
import type StickRangeService from 'kiln/services/stick-range'
import type TeamHistoryService from 'kiln/services/team-history'

interface Bin {
  style: SafeString
  outside: boolean
}

interface Mark {
  label: string
  style: SafeString
  median: boolean
}

interface Chance {
  label: string
  percent: number
  text: string
}

const WEEK = 7
const RUNS = DEFAULT_RUNS.toLocaleString('en-US')
const day = (value: number) => String(Math.round(value * 10) / 10)
const percent = (share: number) => Math.round(share * 100)

/**
 * The forecast of a plan (board Plan of the design canvas, Kiln Tracker FR-24 and FR-25): when what
 * is left lands, the chart of where the plan ends in the runs, the chance to land within 1, 2 and 3
 * weeks, and the item that sets the span. Each number comes from the tracker engine. The runs place
 * the bars by blockers only, as the Plan tile of the stack page does, so the two pages agree.
 */
export default class PlanForecast extends Component<{ Args: { items: PlanWorkItem[] } }> {
  @service('team-history') declare teamHistory: TeamHistoryService
  @service('stick-range') declare stickRange: StickRangeService

  get team(): string | null {
    return mainTeamOf(this.args.items)
  }

  get history() {
    return this.team === null ? null : this.teamHistory.of(this.team)
  }

  @cached
  get result(): Forecast | null {
    const history = this.history
    if (history === null) return null
    return forecast(planItems(this.args.items), history, {
      mode: PlaceMode.Blockers,
      defaultEstimate: TEAM_DEFAULT_ESTIMATE,
    })
  }

  get ready() {
    const result = this.result
    return result?.ready ? result : null
  }

  get title(): string {
    return this.ready ? `What is left ${sayDuration(describeDuration(this.ready.days))}.` : ''
  }

  /** The runs and the times of the team, then the check of the ranges, or why no forecast shows. */
  get notes(): string[] {
    const team = this.team ?? 'the team'
    const history = this.history
    const result = this.result
    if (history === null || result === null)
      return [
        `Kiln has no history of ${team}, so it gives no forecast. The story stick shows the points.`,
      ]
    if (!result.ready)
      return [
        `${team} has ${result.live} Live issues. A forecast needs ${result.need}, so Kiln gives none yet.`,
      ]
    const { perPoint, ship } = history
    const check = this.teamHistory.checkOf(team)
    return [
      `${RUNS} seeded runs of the ranges, by blockers only. Build time ${day(perPoint.min)} to ${day(perPoint.max)} days for each point, most likely ${day(perPoint.median)}, from ${history.live} Live issues of ${team}. Ship time from merge to Live ${day(ship.min)} to ${day(ship.max)} days.`,
      ...(check === null ? [] : [sayRangeCheck(team, check)]),
    ]
  }

  get chances(): Chance[] {
    const ready = this.ready
    if (!ready) return []
    return [1, 2, 3].map(weeks => {
      const share = percent(chanceWithin(ready.spans, weeks * WEEK))
      const label = `Within ${weeks} ${weeks === 1 ? 'week' : 'weeks'}`
      return { label, percent: share, text: `${share}%` }
    })
  }

  /** The runs of the whole plan in points. The story stick asks the same, so the worker runs once. */
  @cached
  get request(): StickRequest {
    return { items: this.args.items, mode: PlaceMode.Blockers.value }
  }

  get range(): SpanRange | null {
    return this.ready ? this.stickRange.of(this.request) : null
  }

  /** The chart: each bin from the first to the last, as a share of the highest bin. */
  @cached
  get chart(): { bins: Bin[]; marks: Mark[]; axis: string[] } | null {
    const range = this.range
    if (range === null || range.bins.length === 0) return null
    const { bins } = range
    const from = bins[0]!.from
    const width = bins.at(-1)!.to - from
    const top = Math.max(...bins.map(bin => bin.count))
    const at = (points: number) => `${((points - from) / width) * 100}%`
    return {
      bins: bins.map(bin => ({
        style: htmlSafe(`block-size: ${(bin.count / top) * 100}%`),
        outside: bin.to <= range.p10 || bin.from >= range.p90,
      })),
      marks: [
        {
          label: `P10 ${formatPoints(range.p10)}`,
          style: htmlSafe(`inset-inline-start: ${at(range.p10)}`),
          median: false,
        },
        {
          label: `Median ${formatPoints(range.p50)}`,
          style: htmlSafe(`inset-inline-start: ${at(range.p50)}`),
          median: true,
        },
        {
          label: `P90 ${formatPoints(range.p90)}`,
          style: htmlSafe(`inset-inline-start: ${at(range.p90)}`),
          median: false,
        },
      ],
      axis: [from, from + width / 2, from + width].map(formatPoints),
    }
  }

  get chartLabel(): string {
    const marks = this.chart?.marks.map(mark => mark.label).join(', ') ?? ''
    return `Where the plan ends in ${RUNS} runs, in points of difficulty: ${marks}.`
  }

  get driver(): string {
    const range = this.range
    if (range === null) return ''
    const driver = spanDriver(planItems(this.args.items), range.share)
    if (driver === null) return ''
    return `${driver.id} sets the span in ${percent(driver.share)}% of the runs: its range is ${driver.min} to ${driver.max} points. A smaller range for ${driver.id} makes the forecast shorter.`
  }

  binPoints = formatPoints(BIN_POINTS)

  <template>
    <div class='kiln-forecast' data-test-kiln-plan-forecast>
      <Card class='kiln-card kiln-forecast-lead' as |c|>
        <c.Content>
          {{#if this.title}}
            <h3 class='kiln-forecast-title' data-test-kiln-plan-forecast-title>{{this.title}}</h3>
          {{/if}}
          {{#each this.notes as |note|}}
            <p class='kiln-muted' data-test-kiln-plan-forecast-note>{{note}}</p>
          {{/each}}
        </c.Content>
      </Card>
      {{#if this.ready}}
        <div class='kiln-forecast-cards'>
          <Card class='kiln-card' as |c|>
            <c.Header>
              <h3 class='kiln-stack-tile-name' id='kiln-forecast-runs'>Where the plan ends in
                {{RUNS}}
                runs</h3>
              <c.Description>Points of difficulty · one bar for each
                {{this.binPoints}}
                points</c.Description>
            </c.Header>
            <c.Content>
              {{#if this.chart}}
                {{! A histogram of the runs: no Joinery or Lattice part draws one, and a chart
                  library would break the script budget of the PWA (NFR-1). }}
                <figure class='kiln-runs' aria-labelledby='kiln-forecast-runs'>
                  <div class='kiln-runs-plot' role='img' aria-label={{this.chartLabel}}>
                    {{#each this.chart.bins as |bin|}}
                      <span
                        class='kiln-runs-bin'
                        data-outside={{if bin.outside 'true'}}
                        style={{bin.style}}
                        data-test-kiln-plan-runs-bin
                      ></span>
                    {{/each}}
                    {{#each this.chart.marks as |mark|}}
                      <span
                        class='kiln-runs-mark'
                        data-median={{if mark.median 'true'}}
                        style={{mark.style}}
                        aria-hidden='true'
                        data-test-kiln-plan-runs-mark
                      >{{mark.label}}</span>
                    {{/each}}
                  </div>
                  <div class='kiln-runs-axis' aria-hidden='true'>
                    {{#each this.chart.axis as |tick|}}<span>{{tick}}</span>{{/each}}
                  </div>
                  <figcaption class='kiln-muted'>The runs draw each work item from its range. Light
                    bars are outside P10 to P90.</figcaption>
                </figure>
              {{else}}
                <p class='kiln-muted'>Kiln runs the plan.</p>
              {{/if}}
            </c.Content>
          </Card>
          <Card class='kiln-card' as |c|>
            <c.Header>
              <h3 class='kiln-stack-tile-name'>Chance to land</h3>
            </c.Header>
            <c.Content>
              <ul class='kiln-chances'>
                {{#each this.chances as |chance|}}
                  <li class='kiln-chance' data-test-kiln-plan-chance>
                    <span>{{chance.label}}</span>
                    <Progress @value={{chance.percent}} aria-label={{chance.label}} />
                    <b>{{chance.text}}</b>
                  </li>
                {{/each}}
              </ul>
              {{#if this.driver}}
                <p class='kiln-forecast-driver' data-test-kiln-plan-driver>{{this.driver}}</p>
              {{/if}}
            </c.Content>
          </Card>
        </div>
      {{/if}}
    </div>
  </template>
}
