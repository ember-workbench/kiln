import Component from '@glimmer/component'
import type { TOC } from '@ember/component/template-only'
import { htmlSafe, type SafeString } from '@ember/template'
import { Card } from '@ember-joinery/ember'
import type { CycleRow, CyclesAnswer } from '@kiln/flags/cycles'
import { SourceChip } from './sections.gts'
import { axisOf, chartSummaryOf, noFlagOf, partsOf, tenth, type ChartPart } from './text.ts'

const totalOf = (row: CycleRow) => `${tenth(row.total ?? 0)} d`
// A mark (a step, a halt, the deploy) has no width: its size comes from the CSS of its kind.
const partStyle = (part: ChartPart): SafeString =>
  htmlSafe(
    part.width > 0
      ? `inset-inline-start: ${part.left}%; inline-size: ${part.width}%`
      : `inset-inline-start: ${part.left}%`,
  )
const leftStyle = (left: number): SafeString => htmlSafe(`inset-inline-start: ${left}%`)

/** One feature of the chart: its stages and marks, and the place of its total. */
interface BarItem {
  row: CycleRow
  parts: ChartPart[]
  totalStyle: SafeString
}

const CycleBar: TOC<{ Args: { item: BarItem } }> = <template>
  <div class='kiln-cycles-row' data-test-kiln-cycles-row>
    <span class='kiln-cycles-row-name'>
      <code class='kiln-cycles-flag'>{{@item.row.flag}}</code>
      <SourceChip @source={{@item.row.source}} />
      <span class='kiln-muted kiln-cycles-small'>{{@item.row.likelyDays}} d</span>
    </span>
    <div class='kiln-cycles-track'>
      {{#each @item.parts as |part|}}
        <i class='kiln-cycles-part' data-kind={{part.kind}} style={{partStyle part}}></i>
      {{/each}}
      <span class='kiln-muted kiln-cycles-total' style={{@item.totalStyle}}>{{totalOf
          @item.row
        }}</span>
    </div>
  </div>
</template>

/** The stages and the marks of a bar. */
const Legend: TOC<object> = <template>
  <ul class='kiln-cycles-legend' aria-label='Legend of the cycles'>
    <li><i class='kiln-cycles-key' data-kind='build'></i>Build</li>
    <li><i class='kiln-cycles-key' data-kind='wait'></i>Wait</li>
    <li><i class='kiln-cycles-key' data-kind='rollout'></i>Rollout</li>
    <li><i class='kiln-cycles-key' data-kind='bake'></i>Bake</li>
    <li><i class='kiln-cycles-key' data-kind='step'></i>A step of the rollout</li>
    <li><i class='kiln-cycles-key' data-kind='halt'></i>A halt (Benchdog only)</li>
    <li><i class='kiln-cycles-key' data-kind='deploy'></i>Live at the deploy (no flag)</li>
  </ul>
</template>

/** The newest feature with no flag, whose Live event is a deployment. */
const NoFlag: TOC<{ Args: { feature: { flag: string; stages: string[] } } }> = <template>
  <div class='kiln-cycles-no-flag' data-test-kiln-cycles-no-flag>
    <span><code class='kiln-cycles-flag'>{{@feature.flag}}</code>
      has no flag. Its stages:</span>
    <ol class='kiln-cycles-stages' aria-label='Stages of {{@feature.flag}}, a feature with no flag'>
      {{#each @feature.stages as |stage|}}
        <li class='kiln-cycles-stage' data-state='done'>{{stage}}</li>
      {{/each}}
    </ol>
    <span class='kiln-muted'>Rollout 0 days, bake 0 days.</span>
  </div>
</template>

/** The cycles of the last 12 features, as a chart of their stages. */
export default class LastCycles extends Component<{ Args: { answer: CyclesAnswer } }> {
  get axis(): number {
    return axisOf(this.args.answer.cycles)
  }

  get ticks(): { label: string; style: SafeString }[] {
    const axis = this.axis
    const step = axis <= 20 ? 2 : 5
    return Array.from({ length: Math.floor(axis / step) + 1 }, (_, i) => ({
      label: `${i * step} d`,
      style: leftStyle(((i * step) / axis) * 100),
    }))
  }

  get rows(): BarItem[] {
    const axis = this.axis
    return this.args.answer.cycles.map(row => ({
      row,
      parts: partsOf(row, axis),
      totalStyle: leftStyle(((row.total ?? 0) / axis) * 100),
    }))
  }

  get chartSummary(): string {
    return chartSummaryOf(this.args.answer)
  }

  get noFlag() {
    return noFlagOf(this.args.answer)
  }

  <template>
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
              <CycleBar @item={{item}} />
            {{/each}}
          </div>
        </div>
        <Legend />
        {{#if this.noFlag}}
          <NoFlag @feature={{this.noFlag}} />
        {{/if}}
        <p class='kiln-muted kiln-cycles-small'>Each bar starts at the first start of the feature.
          Kiln reads the steps and the halts from the audit log of Benchdog. It polls a read-only
          source every 5 minutes for its steps. It reads the merges from GitHub.</p>
      </c.Content>
    </Card>
  </template>
}
