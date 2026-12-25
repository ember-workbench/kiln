import Component from '@glimmer/component'
import type { TOC } from '@ember/component/template-only'
import { cached } from '@glimmer/tracking'
import { service } from '@ember/service'
import { Card, Label, NativeSelect, Progress } from '@ember-joinery/ember'
import { LatticeGrid } from '@ember-lattice/ember'
import {
  estimateInsights,
  progressOf,
  projects,
  stageCounts,
  type ScopeProgress,
  type SizeInsight,
} from '@kiln/tracker-docs'
import type TrackerService from 'kiln/services/tracker'
import {
  checkWords,
  daysWords,
  donePercent,
  insideWords,
  progressWords,
  scopeLine,
} from './text.ts'

export interface EstimatesSignature {
  Args: {
    /** The project of the insights, or null for the whole team. */
    project: string | null
    onProjectChange: (project: string | null) => void
  }
}

const TEAM = ''
const rowId = (size: SizeInsight) => String(size.median)
const sizeOf = (size: SizeInsight) => (size.median === 1 ? '1 day' : `${size.median} days`)
const liveOf = (size: SizeInsight) => String(size.count)
const insideOf = (size: SizeInsight) => insideWords(size.inside, size.count)
const overOf = (size: SizeInsight) => String(size.over)
const liveDaysOf = (size: SizeInsight) => daysWords(size.live)

interface ProgressRow {
  name: string
  words: string
  percent: number
}

const rowsOf = (list: ScopeProgress[]): ProgressRow[] =>
  list.map(progress => ({
    name: progress.name,
    words: progressWords(progress),
    percent: donePercent(progress),
  }))

/** The days to Live of each likely time. */
const SizeGrid: TOC<{ Args: { sizes: SizeInsight[] } }> = <template>
  <LatticeGrid
    @data={{@sizes}}
    @getRowId={{rowId}}
    @label='The days to Live of each likely time'
    as |g|
  >
    <g.Column @id='size' @label='Likely' @size={{96}} @value={{sizeOf}} />
    <g.Column @id='live' @label='Live issues' @size={{96}} @value={{liveOf}} />
    <g.Column @id='inside' @label='Inside the range' @size={{128}} @value={{insideOf}} />
    <g.Column @id='over' @label='Over the pessimistic time' @size={{176}} @value={{overOf}} />
    <g.Column @id='live-days' @label='Days to Live' @size={{200}} @value={{liveDaysOf}} />
  </LatticeGrid>
</template>

/** The field that picks the whole team or one project. */
const ScopeField: TOC<{
  Args: { project: string | null; names: string[]; onPick: (value: string) => void }
}> = <template>
  <div class='kiln-issue-point-field kiln-estimates-scope'>
    <Label for='kiln-estimates-scope'>Scope</Label>
    <NativeSelect
      id='kiln-estimates-scope'
      @value={{if @project @project ''}}
      @onValueChange={{@onPick}}
      as |s|
    >
      <s.Option @value=''>The whole team</s.Option>
      {{#each @names as |name|}}
        <s.Option @value={{name}}>{{name}}</s.Option>
      {{/each}}
    </NativeSelect>
  </div>
</template>

/**
 * The insights of the estimates (Kiln Tracker WI-23, FR-25 and FR-26) for the team or one
 * project: the range check, the days to Live of each likely time, the progress of the
 * projects and the cycles, and the issues in each state. No design board has this screen, so it
 * uses the parts of the InsightsCycles board: the head, the cards and a Lattice grid.
 */
export default class EstimatesPage extends Component<EstimatesSignature> {
  @service declare tracker: TrackerService

  get teamKey(): string {
    void this.tracker.revision
    return this.tracker.team?.team().key ?? ''
  }

  get scope() {
    return { project: this.args.project }
  }

  @cached
  get insights() {
    void this.tracker.revision
    const team = this.tracker.team
    return team ? estimateInsights(team, this.scope) : null
  }

  get scopeLine(): string {
    return scopeLine(this.teamKey, this.args.project, this.insights?.live ?? 0)
  }

  get check(): string {
    return this.insights ? checkWords(this.insights, this.args.project ?? this.teamKey) : ''
  }

  get sizes(): SizeInsight[] {
    return this.insights?.sizes ?? []
  }

  get projectNames(): string[] {
    void this.tracker.revision
    const team = this.tracker.team
    return team ? projects(team).map(project => project.name) : []
  }

  @cached
  get progress(): { projects: ProgressRow[]; cycles: ProgressRow[] } {
    void this.tracker.revision
    const team = this.tracker.team
    if (!team) return { projects: [], cycles: [] }
    const all = progressOf(team)
    const shown = this.args.project
      ? all.projects.filter(project => project.name === this.args.project)
      : all.projects
    return { projects: rowsOf(shown), cycles: this.args.project ? [] : rowsOf(all.cycles) }
  }

  get flow() {
    void this.tracker.revision
    const team = this.tracker.team
    return team ? stageCounts(team, this.scope) : []
  }

  pickScope = (value: string): void => {
    this.args.onProjectChange(value === TEAM ? null : value)
  }

  <template>
    <section class='kiln-cycles' data-test-kiln-estimates>
      <header class='kiln-cycles-head'>
        <div class='kiln-cycles-title'>
          <span class='kiln-muted' data-test-kiln-estimates-scope>{{this.scopeLine}}</span>
        </div>
        <h2 class='kiln-cycles-h2'>Estimates</h2>
        <p class='kiln-muted kiln-cycles-lead'>
          Kiln compares the days to Live of each Live issue with its range, from the optimistic time
          to the pessimistic time. The days go from the first start to Live. All times are calendar
          days.
        </p>
        <ScopeField @project={{@project}} @names={{this.projectNames}} @onPick={{this.pickScope}} />
      </header>

      <Card as |c|>
        <c.Header>
          <c.Title><h2 class='kiln-cycles-h2'>The check of the ranges</h2></c.Title>
        </c.Header>
        <c.Content class='kiln-cycles-check'>
          <p data-test-kiln-estimates-check>{{this.check}}</p>
          {{#if this.sizes.length}}
            <div class='kiln-estimates-grid'>
              <SizeGrid @sizes={{this.sizes}} />
            </div>
          {{/if}}
        </c.Content>
      </Card>

      <div class='kiln-cycles-columns'>
        <Card as |c|>
          <c.Header>
            <c.Title><h2 class='kiln-cycles-h2'>Projects and cycles</h2></c.Title>
          </c.Header>
          <c.Content class='kiln-cycles-check'>
            <ul class='kiln-estimates-progress' aria-label='Projects'>
              {{#each this.progress.projects as |row|}}
                <li data-test-kiln-estimates-project>
                  <span class='kiln-estimates-name'>{{row.name}}</span>
                  <span class='kiln-muted'>{{row.words}}</span>
                  <Progress @value={{row.percent}} aria-label='Days done of {{row.name}}' />
                </li>
              {{/each}}
            </ul>
            {{#if this.progress.cycles.length}}
              <ul class='kiln-estimates-progress' aria-label='Cycles'>
                {{#each this.progress.cycles as |row|}}
                  <li data-test-kiln-estimates-cycle>
                    <span class='kiln-estimates-name'>{{row.name}}</span>
                    <span class='kiln-muted'>{{row.words}}</span>
                    <Progress @value={{row.percent}} aria-label='Days done of {{row.name}}' />
                  </li>
                {{/each}}
              </ul>
            {{/if}}
          </c.Content>
        </Card>
        <Card as |c|>
          <c.Header>
            <c.Title><h2 class='kiln-cycles-h2'>The flow of the states</h2></c.Title>
          </c.Header>
          <c.Content>
            <ol class='kiln-cycles-stages' aria-label='The issues in each state now'>
              {{#each this.flow as |stage|}}
                <li class='kiln-cycles-stage' data-test-kiln-estimates-flow>{{stage.label}}
                  {{stage.count}}</li>
              {{/each}}
            </ol>
          </c.Content>
        </Card>
      </div>
    </section>
  </template>
}
