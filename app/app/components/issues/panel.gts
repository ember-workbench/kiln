import Component from '@glimmer/component'
import type { TOC } from '@ember/component/template-only'
import { tracked } from '@glimmer/tracking'
import { array, fn, hash } from '@ember/helper'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { service } from '@ember/service'
import { Avatar, Badge, Button, Input, Label, NativeSelect } from '@ember-joinery/ember'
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
import { effectText, hint, moveText, presenceText, stageDays } from './text.ts'
import { followers } from '../planning/text.ts'

type Field = 'min' | 'median' | 'max'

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
const initialOf = (login: string) => login.charAt(0).toUpperCase()
/** An agent has the soft blue avatar of board Issues. */
const isAgent = (login: string) => login.startsWith('agent-')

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

  /** An estimate that the form refuses stays here, with its problem, and not in the document. */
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

  get presence(): string {
    const peers = this.tracker.peersOn(this.row.id)
    return peers.length > 0 ? presenceText(peers) : ''
  }

  get waits(): boolean {
    return this.tracker.waiting.some(words => words.endsWith(` ${this.row.display}`))
  }

  startEstimate = () => {
    this.editing = this.row.id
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
      this.draft = {
        id: this.row.id,
        estimate: this.estimate,
        problem: 'Give a time: a number of days, or 6h, 2d or 1w.',
        texts: { [field]: text },
      }
      return
    }
    // A blur can send a second change with the same time before the next render: write it one
    // time only. The row is old until that render, so read the document.
    const now = this.team.issue(this.row.id)?.estimate ?? this.row.estimate
    if (days === (now[field] ?? null) && this.draft?.id !== this.row.id) return
    const estimate = { ...this.estimate, [field]: days }
    // A field with no number takes a number of its neighbours, so the check finds only the order
    // problems of the numbers that the person gave. The form asks for all three later (FR-9).
    const { min, median, max } = estimate
    const filled = {
      min: min ?? median ?? max,
      median: median ?? min ?? max,
      max: max ?? median ?? min,
    }
    const problems = checkEstimate(filled).filter(problem => problem !== EstimateProblem.Missing)
    if (problems[0]) {
      this.draft = { id: this.row.id, estimate, problem: problems[0].word }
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
      <div class='kiln-inspector-head kiln-issue-panel-head'>
        <span class='kiln-issue-head-key' data-test-kiln-issue-key>{{this.row.display}}</span>
        {{#if this.waits}}
          <Badge
            @variant='outline'
            class='kiln-tone'
            data-tone='warn'
            data-test-kiln-issue-waits
          >Waits to sync</Badge>
        {{/if}}
        {{#if this.presence}}
          <span class='kiln-issue-presence' data-test-kiln-issue-presence>{{this.presence}}</span>
          {{#each (this.tracker.peersOn this.row.id) as |login|}}
            <Avatar
              @size='sm'
              class='kiln-issue-avatar'
              data-agent={{if (isAgent login) 'true' 'false'}}
              aria-hidden='true'
              as |a|
            ><a.Fallback>{{initialOf login}}</a.Fallback></Avatar>
          {{/each}}
        {{/if}}
      </div>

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
          <dd class='kiln-issue-estimate'>
            {{#if this.hasEstimate}}
              <div class='kiln-issue-points-fields'>
                {{#each this.fields key='field' as |f|}}
                  <div class='kiln-issue-point-field'>
                    <Label for={{f.id}}>{{f.label}}</Label>
                    <Input
                      id={{f.id}}
                      inputmode='decimal'
                      placeholder='days'
                      @value={{f.value}}
                      @onValueChange={{fn this.typeTime f.field}}
                      {{on 'change' (fn this.setTime f.field)}}
                      {{on 'blur' this.endTyping}}
                    />
                  </div>
                {{/each}}
              </div>
            {{else}}
              <Button @variant='outline' @size='sm' {{on 'click' this.startEstimate}}>Set an
                estimate</Button>
            {{/if}}
            {{#if this.problem}}
              <p
                class='kiln-issue-problem'
                role='alert'
                data-test-kiln-issue-error
              >{{this.problem}}</p>
            {{/if}}
            {{#if this.forecastOn}}
              <p class='kiln-issue-hint' data-test-kiln-issue-hint>{{this.hint}}</p>
            {{/if}}
          </dd>

          <dt data-pad='pill'>Stages</dt>
          <dd class='kiln-issue-stages'>
            {{#each this.stages as |stage|}}
              <span
                class='kiln-issue-stage'
                data-state={{stage.state.value}}
                data-test-kiln-issue-stage
              >
                {{stage.label}}
                {{#if stage.days}}<span class='kiln-issue-stage-days'>{{stage.days}}</span>{{/if}}
              </span>
            {{/each}}
          </dd>

          <dt data-test-kiln-issue-field-name>Assignee</dt>
          <dd data-test-kiln-issue-field-value>{{if
              this.row.assignee
              this.row.assignee
              'No assignee'
            }}</dd>

          <dt data-test-kiln-issue-field-name>Blocked by</dt>
          <dd data-test-kiln-issue-field-value class='kiln-issue-related'>
            {{#each this.blockedBy as |other|}}
              <RelatedIssue @row={{other}} @onOpen={{this.tracker.select}} />
            {{else}}
              <span class='kiln-muted'>Nothing</span>
            {{/each}}
          </dd>

          <dt data-test-kiln-issue-field-name>Blocks</dt>
          <dd data-test-kiln-issue-field-value class='kiln-issue-related'>
            {{#each this.blocks as |other|}}
              <RelatedIssue @row={{other}} @onOpen={{this.tracker.select}} />
            {{else}}
              <span class='kiln-muted'>Nothing</span>
            {{/each}}
          </dd>

          <dt data-test-kiln-issue-field-name>Plan</dt>
          <dd data-test-kiln-issue-field-value>
            {{#if this.row.project}}
              {{#if this.stickOn}}
                <LinkTo
                  @route='issue-stick'
                  @query={{hash project=this.row.project cycle=null}}
                  class='kiln-ink-link'
                  data-test-kiln-issue-plan-link
                >{{this.row.project}}</LinkTo>
              {{else}}
                <Badge @variant='secondary'>{{this.row.project}}</Badge>
              {{/if}}
            {{else}}
              <span class='kiln-muted'>Not in a plan</span>
            {{/if}}
          </dd>

          <dt data-test-kiln-issue-field-name>Flag</dt>
          <dd data-test-kiln-issue-field-value>
            {{#if this.row.flag}}
              <code class='kiln-issue-flag'>{{this.row.flag}}</code>
            {{else}}
              <span class='kiln-muted'>No flag</span>
            {{/if}}
          </dd>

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
            <section aria-label='Triage' class='kiln-issue-triage'>
              <h3 class='kiln-inspector-title'>Triage</h3>
              <div class='kiln-issue-triage-actions'>
                <Button @size='sm' {{on 'click' this.accept}}>Accept</Button>
                <Button @variant='outline' @size='sm' {{on 'click' this.decline}}>Decline</Button>
              </div>
              <div class='kiln-issue-triage-actions'>
                <Label for='kiln-issue-duplicate'>Duplicate of</Label>
                <NativeSelect
                  id='kiln-issue-duplicate'
                  @value={{this.duplicateOf}}
                  @onValueChange={{this.pickDuplicate}}
                  as |s|
                >
                  <s.Option @value=''>–</s.Option>
                  {{#each this.duplicateChoices as |other|}}
                    <s.Option @value={{other.id}}>{{other.display}} {{other.title}}</s.Option>
                  {{/each}}
                </NativeSelect>
                <Button
                  @variant='outline'
                  @size='sm'
                  disabled={{this.noDuplicate}}
                  {{on 'click' this.markDuplicate}}
                >Mark as duplicate</Button>
              </div>
            </section>
          {{/if}}
        {{/if}}

        {{#if this.effect}}
          <section class='kiln-inspector-card kiln-issue-effect' data-test-kiln-issue-effect>
            <h3 class='kiln-inspector-title'>Effect on the plan</h3>
            <p class='kiln-inspector-text'>{{this.effect}}</p>
          </section>
        {{/if}}

        <section aria-label='Activity' class='kiln-issue-activity'>
          <h3 class='kiln-inspector-title'>Activity</h3>
          <ol>
            {{#each this.activity as |entry|}}
              <li data-test-kiln-issue-activity><span class='kiln-issue-when'>{{entry.when}}</span>
                <span>{{entry.text}}</span></li>
            {{/each}}
          </ol>
        </section>

        {{#if this.planningOn}}
          <section aria-label='Subscribers' class='kiln-issue-follow'>
            <h3 class='kiln-inspector-title'>Subscribers</h3>
            <p data-test-kiln-issue-subscribers>{{this.followers}}</p>
            {{#if this.canSubscribe}}
              <Button @variant='outline' @size='sm' {{on 'click' this.toggleSubscription}}>{{if
                  this.subscribed
                  'Unsubscribe'
                  'Subscribe'
                }}</Button>
            {{/if}}
          </section>

          <section aria-label='Attachments' class='kiln-issue-attachments'>
            <h3 class='kiln-inspector-title'>Attachments</h3>
            <ul>
              {{#each this.attachments as |link|}}
                <li><a
                    href={{link.url}}
                    target='_blank'
                    rel='noopener noreferrer'
                    data-test-kiln-issue-attachment
                  >{{link.title}}</a></li>
              {{else}}
                <li class='kiln-muted'>No links</li>
              {{/each}}
            </ul>
            <form class='kiln-planning-form' {{on 'submit' this.attach}}>
              <div class='kiln-planning-field'>
                <Label for='kiln-link-title'>Link title</Label>
                <Input
                  id='kiln-link-title'
                  @value={{this.linkTitle}}
                  @onValueChange={{this.setLinkTitle}}
                />
              </div>
              <div class='kiln-planning-field'>
                <Label for='kiln-link-url'>Link URL</Label>
                <Input
                  id='kiln-link-url'
                  type='url'
                  @value={{this.linkUrl}}
                  @onValueChange={{this.setLinkUrl}}
                />
              </div>
              <Button @variant='outline' @size='sm' type='submit'>Attach the link</Button>
            </form>
          </section>
        {{/if}}
      </div>
    </div>
  </template>
}

/** A link to a blocker or a blocked issue, with its title and state. */
const RelatedIssue: TOC<{ Args: { row: IssueRow; onOpen: (id: string) => void } }> = <template>
  <Button @variant='link' class='kiln-issue-related-link' {{on 'click' (fn @onOpen @row.id)}}><span
      class='kiln-issue-key'
    >{{@row.display}}</span>
    {{@row.title}}
    <span class='kiln-muted'>· {{@row.stateName}}</span></Button>
</template>
