import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { array, fn, hash } from '@ember/helper'
import { LinkTo } from '@ember/routing'
import { service } from '@ember/service'
import { Badge } from '@ember-joinery/ember'
import { ago } from '@kiln/pr'
import {
  checkEstimate,
  EstimateProblem,
  parseDays,
  StateCategory,
  type EstimateInput,
} from '@kiln/tracker'
import {
  attachments,
  cycles,
  issueRows,
  planEffect,
  Priority,
  openProjectNames,
  projects,
  RelationKind,
  sizeHint,
  StageMark,
  stagesOf,
  subscribed,
  subscribers,
  type IssueRow,
} from '@kiln/tracker-docs'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type TrackerService from 'kiln/services/tracker'
import CustomRows from './custom-rows.gts'
import InlineEdit, { type Part, type Values } from './inline-edit.gts'
import {
  ActivitySection,
  AttachmentsSection,
  EditRow,
  EffectSection,
  EstimateRow,
  PanelHead,
  ProjectValue,
  RelatedRow,
  StageList,
  SubscribersSection,
  TriageSection,
} from './panel-parts.gts'
import type { Choice } from './select-field.gts'
import {
  effectText,
  hint,
  moveText,
  peopleOf,
  personStates,
  presenceText,
  PRIORITY,
  stageDays,
} from './text.ts'
import { followers } from '../planning/text.ts'

/** The three times of an estimate, in the order of the form. */
const TIMES = [
  ['min', 'Optimistic'],
  ['median', 'Likely'],
  ['max', 'Pessimistic'],
] as const

/** The tone of the chip of each category, as the Issues board colours it. */
const TONE: ReadonlyMap<StateCategory, string> = new Map<StateCategory, string>([
  [StateCategory.Triage, 'fail'],
  [StateCategory.Started, 'amber'],
  [StateCategory.Review, 'review'],
  [StateCategory.InRelease, 'warn'],
  [StateCategory.Live, 'ok'],
])

const PRIORITIES: readonly Choice[] = [
  ...[...PRIORITY].map(([priority, { name }]) => ({ value: priority.value, text: name })),
  { value: Priority.None.value, text: 'No priority' },
]

const iso = (at: number) => new Date(at).toISOString()

/** The names as choices, with the value that the issue has now, each one once. */
const nameChoices = (names: readonly string[], now: string | null): Choice[] =>
  [...new Set(now ? [...names, now] : names)].map(name => ({ value: name, text: name }))

/** The times that the person typed, or the reason that Kiln cannot save them (FR-5, D2). */
function readTimes(values: Values): { estimate: EstimateInput } | { problem: string } {
  const days = TIMES.map(([, label]) => values[label] || null).map(text => text && parseDays(text))
  if (TIMES.some(([, label], i) => values[label] && days[i] == null))
    return { problem: 'Give a time: a number of days, or 6h, 2d or 1w.' }
  const [min, median, max] = days as (number | null)[]
  // A time with no number takes a number of its neighbours, so the check finds only the problems
  // of the times that the person gave. Each time is optional (FR-9).
  const filled = {
    min: min ?? median ?? max,
    median: median ?? min ?? max,
    max: max ?? median ?? min,
  }
  const problem = checkEstimate(filled).find(found => found !== EstimateProblem.Missing)
  return problem ? { problem: problem.word } : { estimate: { min, median, max } }
}

export interface IssuePanelSignature {
  Args: { row: IssueRow; now: number }
}

/**
 * The issue panel (Kiln Tracker WI-13). A person edits each value in place (`InlineEdit`): the
 * title, the state, the priority, the three times (FR-5, FR-9) with the hint of the team history
 * (FR-25), the assignee, the project, the flag, the cycle, the type, the custom fields (FR-29) and
 * the blockers (FR-10). Then the stages up to Live (FR-11), the effect on the plan and the
 * activity. The head says who else has the issue open (FR-31). Each edit goes to the local copy
 * of the team document; the head says when it waits to sync (FR-12).
 */
class Panel extends Component<IssuePanelSignature> {
  @service declare tracker: TrackerService
  @service declare flags: FlagsService

  /** The plan of the issue links to its story stick (Tracker WI-16). */
  get stickOn(): boolean {
    return this.flags.on(Flag.IssueStick)
  }

  /** Triage, subscriptions, attachments and the cycle load (Tracker WI-22, FR-23). */
  get planningOn(): boolean {
    return this.flags.on(Flag.Planning)
  }

  /** The type and the custom fields of the issue (Tracker WI-26, FR-29). */
  get parityOn(): boolean {
    return this.flags.on(Flag.Parity)
  }

  /** The hint of a size is part of the range check (Tracker WI-23), behind tracker.forecast. */
  get forecastOn(): boolean {
    return this.flags.on(Flag.Forecast)
  }

  get row(): IssueRow {
    return this.args.row
  }

  get team() {
    void this.tracker.revision
    return this.tracker.team!
  }

  get rows(): IssueRow[] {
    return issueRows(this.team)
  }

  /**
   * The answer of a write for the editor of the field: an empty text, or the reason of the
   * refusal. The field shows the reason, so the alert of the page does not show it again.
   */
  answer = (done: boolean): string => {
    if (done) return ''
    const problem = this.tracker.error ?? 'Kiln could not save this value.'
    this.tracker.error = null
    return problem
  }

  /* The fields ---------------------------------------------------------------------------- */

  saveTitle = ({ Title = '' }: Values): string =>
    Title === ''
      ? 'Give the issue a title.'
      : this.answer(
          this.tracker.setField(this.row.id, 'title', Title, `the title of ${this.row.display}`),
        )

  get states(): Choice[] {
    // An issue in In release or Live shows its state, and a person can only move it back.
    return this.team
      .team()
      .workflow.filter(state => state.id === this.row.state || personStates([state]).length > 0)
      .map(state => ({ value: state.id, text: state.name }))
  }

  saveState = ({ State = '' }: Values): string =>
    this.answer(this.tracker.move(this.row.id, State, `the state of ${this.row.display}`))

  get tone(): string {
    return TONE.get(this.row.category) ?? 'neutral'
  }

  get priority(): string {
    return PRIORITY.get(this.row.priority)?.name ?? ''
  }

  savePriority = ({ Priority: value = '' }: Values): string =>
    this.answer(
      this.tracker.setField(this.row.id, 'priority', value, `the priority of ${this.row.display}`),
    )

  get login(): string {
    return this.tracker.source?.login ?? ''
  }

  get people(): Choice[] {
    return nameChoices(peopleOf(this.team, this.rows, this.login), this.row.assignee)
  }

  get projects(): Choice[] {
    return nameChoices(openProjectNames(this.team), this.row.project)
  }

  /** The repos of the project of the issue. A project of an import can have no document. */
  get repos(): readonly string[] {
    return projects(this.team).find(project => project.name === this.row.project)?.repos ?? []
  }

  /** True when the value of the project has links, so it cannot be a button. */
  get projectLinks(): boolean {
    return this.row.project !== null && (this.stickOn || this.repos.length > 0)
  }

  /** True when the team has no project, so the row links to the page that makes one. */
  get noProjects(): boolean {
    return this.planningOn && this.projects.length === 0
  }

  get cycles(): Choice[] {
    return nameChoices(
      cycles(this.team).map(cycle => cycle.name),
      this.row.cycle,
    )
  }

  /** A field with a text or with nothing: the assignee, the project, the flag and the cycle. */
  saveText = (
    field: 'assignee' | 'project' | 'flag' | 'cycle',
    name: string,
    values: Values,
  ): string =>
    this.answer(
      this.tracker.setField(
        this.row.id,
        field,
        values[name] || null,
        `the ${name.toLowerCase()} of ${this.row.display}`,
      ),
    )

  /* The estimate -------------------------------------------------------------------------- */

  get times(): Part[] {
    return TIMES.map(([field, name]) => ({
      name,
      value: String(this.row.estimate[field] ?? ''),
      inputmode: 'decimal',
      placeholder: 'days',
    }))
  }

  get noEstimate(): boolean {
    return this.times.every(time => time.value === '')
  }

  saveEstimate = (values: Values): string => {
    const read = readTimes(values)
    if ('problem' in read) return read.problem
    return this.answer(
      this.tracker.setEstimate(this.row.id, read.estimate, `the estimate of ${this.row.display}`),
    )
  }

  get hint(): string {
    const median = this.row.estimate.median
    const team = this.team.team().key ?? 'the team'
    return hint(team, median, median == null ? null : sizeHint(this.team, median))
  }

  /* The blockers -------------------------------------------------------------------------- */

  /** The issues at the other end of the relations "blocks" of this issue. */
  #related(end: 'from' | 'to'): IssueRow[] {
    const other = end === 'from' ? 'to' : 'from'
    const ids = this.team
      .relations(this.row.id)
      .filter(r => r.kind === RelationKind.Blocks && r[end] === this.row.id)
      .map(r => r[other])
    const rows = new Map(this.rows.map(row => [row.id, row]))
    return ids.flatMap(id => rows.get(id) ?? [])
  }

  get blockedBy(): IssueRow[] {
    return this.#related('to')
  }

  get blocks(): IssueRow[] {
    return this.#related('from')
  }

  /** The other open issues, as the choices of a relation. */
  #others(taken: readonly IssueRow[]): Choice[] {
    const ids = new Set([this.row.id, ...taken.map(row => row.id)])
    return this.rows
      .filter(row => !ids.has(row.id) && row.category !== StateCategory.Canceled)
      .map(row => ({ value: row.id, text: `${row.display} ${row.title}` }))
  }

  get blockerChoices(): Choice[] {
    return this.#others(this.blockedBy)
  }

  get blockedChoices(): Choice[] {
    return this.#others(this.blocks)
  }

  #relate(from: string, to: string, words: string): string {
    return this.answer(this.tracker.relate(from, RelationKind.Blocks, to, words))
  }

  #unrelate(from: string, to: string, words: string): void {
    this.tracker.change(words, (team, author) =>
      team.unrelate(from, RelationKind.Blocks, to, author),
    )
  }

  addBlocker = (id: string): string =>
    this.#relate(id, this.row.id, `a blocker of ${this.row.display}`)

  removeBlocker = (id: string): void =>
    this.#unrelate(id, this.row.id, `a blocker of ${this.row.display}`)

  addBlocked = (id: string): string =>
    this.#relate(this.row.id, id, `an issue blocked by ${this.row.display}`)

  removeBlocked = (id: string): void =>
    this.#unrelate(this.row.id, id, `an issue blocked by ${this.row.display}`)

  /* Triage (Tracker WI-22) ---------------------------------------------------------------- */

  get inTriage(): boolean {
    return this.planningOn && this.row.category === StateCategory.Triage
  }

  #stateOf(category: StateCategory): string | undefined {
    return this.team.team().workflow.find(state => state.category === category)?.id
  }

  accept = () => {
    const backlog = this.#stateOf(StateCategory.Backlog)
    if (backlog) this.tracker.move(this.row.id, backlog, `the accept of ${this.row.display}`)
  }

  decline = () => {
    const canceled = this.#stateOf(StateCategory.Canceled)
    if (canceled) this.tracker.move(this.row.id, canceled, `the decline of ${this.row.display}`)
  }

  /** The other issues of the team that a triage issue can duplicate. */
  get duplicateChoices(): Choice[] {
    return this.#others([])
  }

  markDuplicate = ({ 'Duplicate of': of = '' }: Values): string =>
    this.answer(
      this.tracker.change(`the duplicate ${this.row.display}`, (team, author) =>
        team.markDuplicate(this.row.id, of, author),
      ),
    )

  /* The sections under the fields --------------------------------------------------------- */

  get stages() {
    return stagesOf(this.team, this.row.id, this.args.now).map(stage => ({
      ...stage,
      days: stageDays(stage.days, stage.state === StageMark.Now),
    }))
  }

  get effect(): string {
    const effect = planEffect(this.team, this.row.id)
    return effect ? effectText(effect) : ''
  }

  get activity(): { when: string; text: string }[] {
    const workflow = this.team.team().workflow
    const moves = this.team
      .history(this.row.id)
      .map(change => ({ at: change.at, text: moveText(change, workflow) }))
      .reverse()
    return [...moves, { at: this.row.createdAt, text: `${this.row.createdBy} made the issue` }].map(
      entry => ({ when: ago(iso(entry.at), this.args.now), text: entry.text }),
    )
  }

  get subscribers(): string[] {
    return subscribers(this.team, this.row.id)
  }

  get followers(): string {
    return followers(this.subscribers)
  }

  /** True when the person has a subscription row, which Unsubscribe deletes. */
  get subscribed(): boolean {
    return subscribed(this.team, this.row.id, this.login)
  }

  /** The author and the assignee follow in any case, so they get no Subscribe button. */
  get canSubscribe(): boolean {
    return this.subscribed || !this.subscribers.includes(this.login)
  }

  toggleSubscription = () => {
    const subscribed = this.subscribed
    this.tracker.change(`the subscription to ${this.row.display}`, (team, author) =>
      subscribed ? team.unsubscribe(this.row.id, author) : team.subscribe(this.row.id, author),
    )
  }

  get attachments() {
    return attachments(this.team, this.row.id)
  }

  attach = ({ 'Link title': title = '', 'Link URL': url = '' }: Values): string => {
    if (title === '') return 'Give the link a title.'
    if (!url.startsWith('https://')) return 'Give a link that starts with https://.'
    return this.answer(
      this.tracker.change(`a link on ${this.row.display}`, (team, author) =>
        team.attach(this.row.id, { title, url }, author),
      ),
    )
  }

  /* The head ------------------------------------------------------------------------------ */

  get peers(): string[] {
    return this.tracker.peersOn(this.row.id)
  }

  get presence(): string {
    return this.peers.length > 0 ? presenceText(this.peers) : ''
  }

  get waits(): boolean {
    return this.tracker.waiting.some(words => words.endsWith(` ${this.row.display}`))
  }

  <template>
    <div
      class='kiln-issue-panel'
      aria-label='The issue {{@row.display}}'
      data-test-kiln-issue-panel
    >
      <PanelHead
        @display={{@row.display}}
        @waits={{this.waits}}
        @presence={{this.presence}}
        @peers={{this.peers}}
      />

      <div class='kiln-inspector-body kiln-issue-body'>
        <h2 class='kiln-issue-panel-title'>
          <InlineEdit
            @name='Title'
            @parts={{array (hash name='Title' value=@row.title)}}
            @onSave={{this.saveTitle}}
          >{{@row.title}}</InlineEdit>
        </h2>

        {{#if this.inTriage}}
          <TriageSection
            @choices={{this.duplicateChoices}}
            @onAccept={{this.accept}}
            @onDecline={{this.decline}}
            @onDuplicate={{this.markDuplicate}}
          />
        {{/if}}

        <dl class='kiln-issue-dl'>
          <EditRow
            @name='State'
            @parts={{array (hash name='State' value=@row.state choices=this.states)}}
            @onSave={{this.saveState}}
          ><Badge
              @variant='outline'
              class='kiln-tone kiln-issue-state'
              data-tone={{this.tone}}
            >{{@row.stateName}}</Badge></EditRow>

          <EditRow
            @name='Priority'
            @parts={{array (hash name='Priority' value=@row.priority.value choices=PRIORITIES)}}
            @onSave={{this.savePriority}}
            @empty={{not this.priority}}
          >{{if this.priority this.priority 'No priority'}}</EditRow>

          <EstimateRow
            @parts={{this.times}}
            @onSave={{this.saveEstimate}}
            @empty={{this.noEstimate}}
            @hint={{if this.forecastOn this.hint}}
          />

          <EditRow
            @name='Assignee'
            @parts={{array
              (hash
                name='Assignee' value=(or @row.assignee '') choices=this.people blank='No assignee'
              )
            }}
            @onSave={{fn this.saveText 'assignee' 'Assignee'}}
            @empty={{not @row.assignee}}
          >{{if @row.assignee @row.assignee 'No assignee'}}</EditRow>

          <RelatedRow
            @name='Blocked by'
            @rows={{this.blockedBy}}
            @choices={{this.blockerChoices}}
            @onOpen={{this.tracker.select}}
            @onAdd={{this.addBlocker}}
            @onRemove={{this.removeBlocker}}
          />

          <RelatedRow
            @name='Blocks'
            @rows={{this.blocks}}
            @choices={{this.blockedChoices}}
            @onOpen={{this.tracker.select}}
            @onAdd={{this.addBlocked}}
            @onRemove={{this.removeBlocked}}
          />

          <EditRow
            @name='Project'
            @parts={{array
              (hash
                name='Project' value=(or @row.project '') choices=this.projects blank='No project'
              )
            }}
            @onSave={{fn this.saveText 'project' 'Project'}}
            @empty={{not @row.project}}
            @action={{if (or this.projectLinks this.noProjects) 'Edit Project'}}
          >{{#if @row.project}}<ProjectValue
                @project={{@row.project}}
                @linked={{this.stickOn}}
                @repos={{this.repos}}
              />{{else}}No project{{#if this.noProjects}}
                <LinkTo @route='planning' class='kiln-ink-link'>Make a project</LinkTo>
              {{/if}}{{/if}}</EditRow>

          <EditRow
            @name='Flag'
            @parts={{array (hash name='Flag' value=(or @row.flag ''))}}
            @onSave={{fn this.saveText 'flag' 'Flag'}}
            @empty={{not @row.flag}}
          >{{#if @row.flag}}<code class='kiln-issue-flag'>{{@row.flag}}</code>{{else}}No flag{{/if}}</EditRow>

          <EditRow
            @name='Cycle'
            @parts={{array
              (hash name='Cycle' value=(or @row.cycle '') choices=this.cycles blank='No cycle')
            }}
            @onSave={{fn this.saveText 'cycle' 'Cycle'}}
            @empty={{not @row.cycle}}
          >{{if @row.cycle @row.cycle 'No cycle'}}</EditRow>

          {{#if this.parityOn}}
            <CustomRows @row={{@row}} @answer={{this.answer}} />
          {{/if}}
        </dl>

        <StageList @stages={{this.stages}} />

        <EffectSection @text={{this.effect}} />

        {{#if this.planningOn}}
          <AttachmentsSection @links={{this.attachments}} @onAttach={{this.attach}} />
        {{/if}}

        <ActivitySection @entries={{this.activity}} />

        {{#if this.planningOn}}
          <SubscribersSection
            @followers={{this.followers}}
            @canSubscribe={{this.canSubscribe}}
            @subscribed={{this.subscribed}}
            @onToggle={{this.toggleSubscription}}
          />
        {{/if}}
      </div>
    </div>
  </template>
}

/** One panel for each issue: an open editor and what the person typed do not go to another issue. */
const IssuePanel: TOC<IssuePanelSignature> = <template>
  {{#each (array @row) key='id' as |row|}}
    <Panel @row={{row}} @now={{@now}} />
  {{/each}}
</template>

export default IssuePanel
