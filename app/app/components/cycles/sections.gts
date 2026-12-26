// The parts of the feature cycles (Kiln Tracker WI-32), as the InsightsCycles board has them.
import type { TOC } from '@ember/component/template-only'
import { Badge, Card, Empty, Progress } from '@ember-joinery/ember'
import InsightsTabs from 'kiln/components/insights-tabs'
import { LatticeGrid } from '@ember-lattice/ember'
import type { CycleRow, CyclesAnswer } from '@kiln/flags/cycles'
import { CyclesState } from '@kiln/flags/cycles-load'
import { checkNote, checkOf, likeNoteOf, sourceWord, tenth, type Metric } from './text.ts'

const is = (a: unknown, b: unknown) => a === b
const rowId = (row: CycleRow) => row.flag
const flagOf = (row: CycleRow) => row.flag
const sourceOf = (row: CycleRow) => sourceWord(row.source)
const likelyDaysOf = (row: CycleRow) => String(row.likelyDays)
const haltsOf = (row: CycleRow) => (row.halts === null ? 'n/a' : String(row.halts))
const rolloutOf = (row: CycleRow) => tenth(row.rollout ?? 0)
const liveOf = (row: CycleRow) => tenth(row.total ?? 0)
const percentOf = (share: number) => Math.round(share * 100)
const isChecked = (answer: CyclesAnswer) => answer.check.count > 0
const checkPercent = (answer: CyclesAnswer) => percentOf(answer.check.rate)

/**
 * The source chip of a feature. The Badge of Joinery gives the chip; the tone says the source:
 * amber for Benchdog, plain for a read-only source, dashed for no flag.
 */
export const SourceChip: TOC<{ Args: { source: string } }> = <template>
  <Badge @variant='outline' class='kiln-cycles-source' data-source={{@source}}>{{sourceWord
      @source
    }}</Badge>
</template>

/** The team of the cycles, the tabs of the Insights area and what Kiln measures. */
export const Head: TOC<{ Args: { scope: string } }> = <template>
  <header class='kiln-cycles-head'>
    <div class='kiln-cycles-title'>
      <span class='kiln-muted' data-test-kiln-cycles-scope>{{@scope}}</span>
    </div>
    <InsightsTabs @current='cycles' />
    <h2 class='kiln-sr-only'>Feature cycles</h2>
    <p class='kiln-muted kiln-cycles-lead'>
      Benchdog gives each step of a rollout, each halt and the Live event. A read-only flag source,
      such as Waffle, gives the steps only, and reports no halts. For a feature with no flag, GitHub
      deployments give the Live event. Kiln measures each feature from its first start to Live. It
      predicts the next feature from the past features most like it.
    </p>
  </header>
</template>

/** One delivery metric. The card of the halts also says where the halts come from. */
const MetricCard: TOC<{ Args: { metric: Metric; coverage: string | undefined } }> = <template>
  <Card class='kiln-cycles-metric' data-test-kiln-cycles-metric>
    <span class='kiln-label'>{{@metric.label}}</span>
    <span class='kiln-cycles-value'>{{@metric.value}}</span>
    <span class='kiln-muted kiln-cycles-small'>{{@metric.detail}}</span>
    {{#if @coverage}}
      <span
        class='kiln-muted kiln-cycles-small kiln-cycles-coverage'
        data-test-kiln-cycles-coverage
      >{{@coverage}}</span>
    {{/if}}
  </Card>
</template>

/** The four delivery metrics (FR-36). */
export const Metrics: TOC<{ Args: { metrics: Metric[]; coverage: string } }> = <template>
  <section class='kiln-cycles-metrics' aria-label='Feature cycles at a glance'>
    {{#each @metrics as |metric index|}}
      <MetricCard @metric={{metric}} @coverage={{if (is index 2) @coverage}} />
    {{/each}}
  </section>
</template>

/** The check of the predictions (FR-35), against the target of 80%. */
export const Check: TOC<{ Args: { answer: CyclesAnswer } }> = <template>
  <Card as |c|>
    <c.Header>
      <c.Title><h2 class='kiln-cycles-h2'>The check of the predictions</h2></c.Title>
    </c.Header>
    <c.Content class='kiln-cycles-check'>
      <p data-test-kiln-cycles-check>{{checkOf @answer}}</p>
      {{#if (isChecked @answer)}}
        <div class='kiln-cycles-target'>
          <Progress
            @value={{checkPercent @answer}}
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
</template>

const LikeGrid: TOC<{ Args: { rows: CycleRow[] } }> = <template>
  <LatticeGrid
    @data={{@rows}}
    @getRowId={{rowId}}
    @label='The 10 Live features most like it'
    as |g|
  >
    <g.Column @id='flag' @label='Flag' @size={{150}} @value={{flagOf}}>
      <:cell as |cell|><code class='kiln-cycles-flag'>{{flagOf cell.data}}</code></:cell>
    </g.Column>
    <g.Column @id='source' @label='Source' @size={{120}} @value={{sourceOf}}>
      <:cell as |cell|><SourceChip @source={{cell.data.source}} /></:cell>
    </g.Column>
    <g.Column @id='likely' @label='Likely days' @size={{88}} @value={{likelyDaysOf}} />
    <g.Column @id='halts' @label='Halts' @size={{64}} @value={{haltsOf}} />
    <g.Column @id='rollout' @label='Rollout, days' @size={{112}} @value={{rolloutOf}} />
    <g.Column @id='live' @label='Start to Live, days' @size={{140}} @value={{liveOf}} />
  </LatticeGrid>
</template>

/** The Live features most like the feature now. */
export const LikeIt: TOC<{ Args: { rows: CycleRow[] } }> = <template>
  <Card class='kiln-cycles-column' as |c|>
    <c.Header>
      <c.Title><h2 class='kiln-cycles-h2'>The 10 Live features most like it</h2></c.Title>
      {{#if @rows.length}}
        <c.Description data-test-kiln-cycles-like-note>{{likeNoteOf @rows}}</c.Description>
      {{/if}}
    </c.Header>
    <c.Content>
      {{#if @rows.length}}
        <div class='kiln-cycles-grid'>
          <LikeGrid @rows={{@rows}} />
        </div>
      {{/if}}
      <p class='kiln-muted kiln-cycles-small'>Kiln compares the likely days, the spread, the issues,
        the teams, the guards and the approval. From the first step, it also compares the halts. A
        source that reports no halts shows n/a.</p>
    </c.Content>
  </Card>
</template>

/** The title and the text of the page with no answer, for each state that has none. */
const EMPTY = new Map<CyclesState, { title: string; text: string }>([
  [
    CyclesState.NoTeam,
    {
      title: 'No team',
      text: 'The feature cycles are the cycles of a team. Ask an owner to add your GitHub login to a team.',
    },
  ],
  [
    CyclesState.NoServer,
    {
      title: 'Kiln has no server',
      text: 'The feature cycles come from the Kiln server. This build has no Kiln server.',
    },
  ],
  [
    CyclesState.Failed,
    { title: 'Kiln cannot show the feature cycles', text: 'Open Insights again later.' },
  ],
])
export const emptyOf = (state: CyclesState) => EMPTY.get(state)

export const CyclesEmpty: TOC<{ Args: { state: CyclesState } }> = <template>
  {{#let (emptyOf @state) as |empty|}}
    <Empty class='kiln-empty' as |e|>
      <e.Header>
        <e.Title data-test-kiln-cycles-empty>{{empty.title}}</e.Title>
        <e.Description>{{empty.text}}</e.Description>
      </e.Header>
    </Empty>
  {{/let}}
</template>
