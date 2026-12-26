import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { array } from '@ember/helper'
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
  issueRows,
  planEffect,
  subscribed,
  subscribers,
  RelationKind,
  sizeHint,
  StageMark,
  stagesOf,
  type IssueRow,
} from '@kiln/tracker-docs'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type TrackerService from 'kiln/services/tracker'
import IssueFields from './fields.gts'
import {
  ActivitySection,
  AttachmentsSection,
  FlagValue,
  PanelHead,
  PlanValue,
  RelatedIssues,
  StageList,
  SubscribersSection,
  EffectSection,
  EstimateValue,
  TriageSection,
  type Field,
} from './panel-parts.gts'
import { effectText, hint, moveText, presenceText, stageDays } from './text.ts'
import { followers } from '../planning/text.ts'

const FIELDS: readonly { field: Field; label: string }[] = [
  { field: 'min', label: 'Optimistic' },
  { field: 'median', label: 'Likely' },
  { field: 'max', label: 'Pessimistic' },
]

/** The tone of the chip of each category, as the Issues board colours it. */
const TONE: ReadonlyMap<StateCategory, string> = new Map<StateCategory, string>([
  [StateCategory.Triage, 'fail'],
  [StateCategory.Started, 'amber'],
  [StateCategory.Review, 'review'],
  [StateCategory.InRelease, 'warn'],
  [StateCategory.Live, 'ok'],
])

const iso = (at: number) => new Date(at).toISOString()

/**
 * The first order problem of an estimate, or undefined. A field with no number takes a number of
 * its neighbours, so the check finds only the problems of the numbers that the person gave. The
 * form asks for all three later (FR-9).
 */
function orderProblem({ min, median, max }: EstimateInput): EstimateProblem | undefined {
  const filled = {
    min: min ?? median ?? max,
    median: median ?? min ?? max,
    max: max ?? median ?? min,
  }
  return checkEstimate(filled).find(problem => problem !== EstimateProblem.Missing)
}

export interface IssuePanelSignature {
  Args: { row: IssueRow; now: number }
}

/**
 * The issue panel (Kiln Tracker WI-13): the three estimate fields (FR-5, FR-9) with the hint of
 * the team history (FR-25), the stages up to Live (FR-11), the blockers (FR-10), the effect on
 * the plan, the activity, and who else has the issue open (FR-31). Each edit goes to the local
 * copy of the team document; the panel says when it waits to sync (FR-12).
 */
export default class IssuePanel extends Component<IssuePanelSignature> {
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

  @tracked duplicateOf = ''
  @tracked linkTitle = ''
  @tracked linkUrl = ''

  /** The cycle as the Issues board has it: "Cycle 4". The load of a cycle is on the Planning page. */
  get cycle(): string {
    return this.row.cycle || 'No cycle'
  }

  get inTriage(): boolean {
    return this.row.category === StateCategory.Triage
  }

  get subscribers(): string[] {
    return subscribers(this.team, this.row.id)
  }

  get followers(): string {
    return followers(this.subscribers)
  }

  get login(): string {
    return this.tracker.source?.login ?? ''
  }

  /** True when the person has a subscription row, which Unsubscribe deletes. */
  get subscribed(): boolean {
    return subscribed(this.team, this.row.id, this.login)
  }

  /** The author and the assignee follow in any case, so they get no Subscribe button. */
  get canSubscribe(): boolean {
    return this.subscribed || !this.subscribers.includes(this.login)
  }

  get attachments() {
    return attachments(this.team, this.row.id)
  }

  /** The other issues of the team that a triage issue can duplicate. */
  get duplicateChoices(): IssueRow[] {
    return issueRows(this.team).filter(
      row => row.id !== this.row.id && row.category !== StateCategory.Canceled,
    )
  }

  #stateOf(category: StateCategory): string | undefined {
    return this.team.team().workflow.find(state => state.category === category)?.id
  }

  /**
   * The refusal of a write of this panel only. A refusal of the page (a board move, a form) shows
   * in the alert of the page, so the panel does not show it a second time.
   */
  @tracked refusal: { id: string; problem: string } | null = null

  #own(done: boolean): boolean {
    this.refusal = done ? null : { id: this.row.id, problem: this.tracker.error ?? '' }
    return done
  }

  accept = () => {
    const backlog = this.#stateOf(StateCategory.Backlog)
    if (!backlog) return
    const ok = this.tracker.change(`the accept of ${this.row.display}`, (team, author) =>
      team.accept(this.row.id, this.estimate, backlog, author),
    )
    this.draft = ok
      ? null
      : { id: this.row.id, estimate: this.estimate, problem: this.tracker.error ?? '' }
  }

  decline = () => {
    const canceled = this.#stateOf(StateCategory.Canceled)
    if (canceled)
      this.#own(this.tracker.move(this.row.id, canceled, `the decline of ${this.row.display}`))
  }

  /** "Mark as duplicate" needs an issue in "Duplicate of" first. */
  get noDuplicate(): boolean {
    return this.duplicateOf === ''
  }

  pickDuplicate = (value: string) => {
    this.duplicateOf = value
  }

  markDuplicate = () => {
    // By ID: each issue with no key yet has the same display key, "HAR-new".
    const of = this.duplicateChoices.find(row => row.id === this.duplicateOf)
    if (!of) return
    this.#own(
      this.tracker.change(`the duplicate ${this.row.display}`, (team, author) =>
        team.markDuplicate(this.row.id, of.id, author),
      ),
    )
  }

  toggleSubscription = () => {
    const subscribed = this.subscribed
    this.#own(
      this.tracker.change(`the subscription to ${this.row.display}`, (team, author) =>
        subscribed ? team.unsubscribe(this.row.id, author) : team.subscribe(this.row.id, author),
      ),
    )
  }

  setLinkTitle = (value: string) => {
    this.linkTitle = value
  }

  setLinkUrl = (value: string) => {
    this.linkUrl = value
  }

  attach = (event: Event) => {
    event.preventDefault()
    const done = this.#own(
      this.tracker.change(`a link on ${this.row.display}`, (team, author) =>
        team.attach(this.row.id, { title: this.linkTitle, url: this.linkUrl }, author),
      ),
    )
    if (done) {
      this.linkTitle = ''
      this.linkUrl = ''
    }
  }

  /** An estimate that the document did not get: a wrong order, or text that is not a time. */
  @tracked draft: {
    id: string
    estimate: EstimateInput
    problem: string
    texts?: Partial<Record<Field, string>>
  } | null = null
  /** The issue that shows its empty estimate fields after "Set an estimate". */
  @tracked editing: string | null = null

  get team() {
    void this.tracker.revision
    return this.tracker.team!
  }

  get row(): IssueRow {
    return this.args.row
  }

  get estimate(): EstimateInput {
    return this.draft?.id === this.row.id ? this.draft.estimate : this.row.estimate
  }

  get problem(): string {
    if (this.draft?.id === this.row.id) return this.draft.problem
    return this.refusal?.id === this.row.id ? this.refusal.problem : ''
  }

  get hasEstimate(): boolean {
    const { min, median, max } = this.row.estimate
    return min != null || median != null || max != null || this.editing === this.row.id
  }

  /** The text of the field that the person types in now: the Input is controlled. */
  @tracked typing: { id: string; field: Field; text: string } | null = null

  typeTime = (field: Field, text: string) => {
    this.typing = { id: this.row.id, field, text }
  }

  /** The field shows the estimate again: the Input can set the typed text after the change. */
  endTyping = () => {
    this.typing = null
  }

  get fields() {
    const texts = this.draft?.id === this.row.id ? this.draft.texts : undefined
    const typing = this.typing?.id === this.row.id ? this.typing : null
    return FIELDS.map(({ field, label }) => {
      const days = this.estimate[field]
      return {
        field,
        label,
        id: `kiln-issue-${field}`,
        value:
          (typing?.field === field ? typing.text : undefined) ??
          texts?.[field] ??
          (days == null ? '' : String(days)),
      }
    })
  }

  /** The hint of a size is part of the range check (Tracker WI-23), behind tracker.forecast. */
  get forecastOn(): boolean {
    return this.flags.on(Flag.Forecast)
  }

  get hint(): string {
    const median = this.row.estimate.median
    const team = this.team.team().key ?? 'the team'
    return hint(team, median, median == null ? null : sizeHint(this.team, median))
  }

  get tone(): string {
    return TONE.get(this.row.category) ?? 'neutral'
  }

  get stages() {
    return stagesOf(this.team, this.row.id, this.args.now).map(stage => ({
      ...stage,
      days: stageDays(stage.days, stage.state === StageMark.Now),
    }))
  }

  get rowsById(): Map<string, IssueRow> {
    return new Map(issueRows(this.team).map(row => [row.id, row]))
  }

  #related(end: 'from' | 'to') {
    const other = end === 'from' ? 'to' : 'from'
    return this.team
      .relations(this.row.id)
      .filter(r => r.kind === RelationKind.Blocks && r[end] === this.row.id)
      .flatMap(r => {
        const row = this.rowsById.get(r[other])
        return row ? [row] : []
      })
  }

  get blockedBy(): IssueRow[] {
    return this.#related('to')
  }

  get blocks(): IssueRow[] {
    return this.#related('from')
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

  get peers(): string[] {
    return this.tracker.peersOn(this.row.id)
  }

  get presence(): string {
    return this.peers.length > 0 ? presenceText(this.peers) : ''
  }

  get waits(): boolean {
    return this.tracker.waiting.some(words => words.endsWith(` ${this.row.display}`))
  }

  startEstimate = () => {
    this.editing = this.row.id
  }

  /**
   * True when the document has this time already. A blur can send a second change with the same time
   * before the next render: Kiln writes it one time only. The row is old until that render, so this
   * reads the document.
   */
  #hasTime(field: Field, days: number | null): boolean {
    const now = this.team.issue(this.row.id)?.estimate ?? this.row.estimate
    return days === (now[field] ?? null) && this.draft?.id !== this.row.id
  }

  /**
   * A new time in one field, in days or as 6h, 2d or 1w (D2): the form checks the order, then
   * writes the estimate in days (FR-5).
   */
  setTime = (field: Field, event: Event) => {
    const text = (event.target as HTMLInputElement).value.trim()
    this.typing = null
    const days = text === '' ? null : parseDays(text)
    if (days === null && text !== '') {
      const problem = 'Give a time: a number of days, or 6h, 2d or 1w.'
      this.draft = {
        id: this.row.id,
        estimate: this.estimate,
        problem,
        texts: { [field]: text },
      }
      return
    }
    if (this.#hasTime(field, days)) return
    const estimate = { ...this.estimate, [field]: days }
    const problem = orderProblem(estimate)
    if (problem) {
      this.draft = { id: this.row.id, estimate, problem: problem.word }
      return
    }
    this.draft = null
    this.tracker.setEstimate(this.row.id, estimate, `the estimate of ${this.row.display}`)
  }

  <template>
    <div
      class='kiln-issue-panel'
      aria-label='The issue {{this.row.display}}'
      data-test-kiln-issue-panel
    >
      <PanelHead
        @display={{this.row.display}}
        @waits={{this.waits}}
        @presence={{this.presence}}
        @peers={{this.peers}}
      />

      <div class='kiln-inspector-body kiln-issue-body'>
        <h2 class='kiln-issue-panel-title'>{{this.row.title}}</h2>

        <dl class='kiln-issue-dl'>
          <dt data-test-kiln-issue-field-name data-pad='pill'>State</dt>
          <dd data-test-kiln-issue-field-value><Badge
              @variant='outline'
              class='kiln-tone kiln-issue-state'
              data-tone={{this.tone}}
            >{{this.row.stateName}}</Badge></dd>

          <dt data-pad='fields'>Estimate</dt>
          <EstimateValue
            @open={{this.hasEstimate}}
            @fields={{this.fields}}
            @onType={{this.typeTime}}
            @onSet={{this.setTime}}
            @onLeave={{this.endTyping}}
            @onOpen={{this.startEstimate}}
            @problem={{this.problem}}
            @hint={{if this.forecastOn this.hint}}
          />

          <dt data-pad='pill'>Stages</dt>
          <StageList @stages={{this.stages}} />

          <dt data-test-kiln-issue-field-name>Assignee</dt>
          <dd data-test-kiln-issue-field-value>{{if
              this.row.assignee
              this.row.assignee
              'No assignee'
            }}</dd>

          <dt data-test-kiln-issue-field-name>Blocked by</dt>
          <RelatedIssues @rows={{this.blockedBy}} @onOpen={{this.tracker.select}} />

          <dt data-test-kiln-issue-field-name>Blocks</dt>
          <RelatedIssues @rows={{this.blocks}} @onOpen={{this.tracker.select}} />

          <dt data-test-kiln-issue-field-name>Plan</dt>
          <PlanValue @project={{this.row.project}} @linked={{this.stickOn}} />

          <dt data-test-kiln-issue-field-name>Flag</dt>
          <FlagValue @flag={{this.row.flag}} />

          <dt data-test-kiln-issue-field-name>Cycle</dt>
          <dd data-test-kiln-issue-field-value>{{this.cycle}}</dd>
        </dl>

        {{#if this.parityOn}}
          {{! One form for each issue: a new issue gets a new draft. }}
          {{#each (array this.row) key='id' as |row|}}
            <IssueFields @row={{row}} />
          {{/each}}
        {{/if}}

        {{#if this.planningOn}}
          {{#if this.inTriage}}
            <TriageSection
              @choices={{this.duplicateChoices}}
              @duplicateOf={{this.duplicateOf}}
              @onPick={{this.pickDuplicate}}
              @onAccept={{this.accept}}
              @onDecline={{this.decline}}
              @onDuplicate={{this.markDuplicate}}
              @none={{this.noDuplicate}}
            />
          {{/if}}
        {{/if}}

        <EffectSection @text={{this.effect}} />

        <ActivitySection @entries={{this.activity}} />

        {{#if this.planningOn}}
          <SubscribersSection
            @followers={{this.followers}}
            @canSubscribe={{this.canSubscribe}}
            @subscribed={{this.subscribed}}
            @onToggle={{this.toggleSubscription}}
          />

          <AttachmentsSection
            @links={{this.attachments}}
            @title={{this.linkTitle}}
            @url={{this.linkUrl}}
            @onTitle={{this.setLinkTitle}}
            @onUrl={{this.setLinkUrl}}
            @onAttach={{this.attach}}
          />
        {{/if}}
      </div>
    </div>
  </template>
}
