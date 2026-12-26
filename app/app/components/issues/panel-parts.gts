import type { TOC } from '@ember/component/template-only'
import { fn, hash } from '@ember/helper'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { Avatar, Badge, Button, Input, Label, NativeSelect } from '@ember-joinery/ember'
import type { Attachment, IssueRow, StageMark } from '@kiln/tracker-docs'

/** One of the three times of an estimate. */
export type Field = 'min' | 'median' | 'max'

interface TimeField {
  field: Field
  label: string
  id: string
  value: string
}

const initialOf = (login: string) => login.charAt(0).toUpperCase()
/** An agent has the soft blue avatar of board Issues. */
const isAgent = (login: string) => login.startsWith('agent-')

/** The key of the issue, "Waits to sync", and who else has it open (FR-31). */
export const PanelHead: TOC<{
  Args: { display: string; waits: boolean; presence: string; peers: string[] }
}> = <template>
  <div class='kiln-inspector-head kiln-issue-panel-head'>
    <span class='kiln-issue-head-key' data-test-kiln-issue-key>{{@display}}</span>
    {{#if @waits}}
      <Badge @variant='outline' class='kiln-tone' data-tone='warn' data-test-kiln-issue-waits>Waits
        to sync</Badge>
    {{/if}}
    {{#if @presence}}
      <span class='kiln-issue-presence' data-test-kiln-issue-presence>{{@presence}}</span>
      {{#each @peers as |login|}}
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
</template>

/** The three estimate fields (FR-5, FR-9). */
const TimeFields: TOC<{
  Args: {
    fields: TimeField[]
    onType: (field: Field, text: string) => void
    onSet: (field: Field, event: Event) => void
    onLeave: () => void
  }
}> = <template>
  <div class='kiln-issue-points-fields'>
    {{#each @fields key='field' as |f|}}
      <div class='kiln-issue-point-field'>
        <Label for={{f.id}}>{{f.label}}</Label>
        <Input
          id={{f.id}}
          inputmode='decimal'
          placeholder='days'
          @value={{f.value}}
          @onValueChange={{fn @onType f.field}}
          {{on 'change' (fn @onSet f.field)}}
          {{on 'blur' @onLeave}}
        />
      </div>
    {{/each}}
  </div>
</template>

/** The stages up to Live (FR-11). */
export const StageList: TOC<{
  Args: { stages: { label: string; state: StageMark; days: string }[] }
}> = <template>
  <dd class='kiln-issue-stages'>
    {{#each @stages as |stage|}}
      <span class='kiln-issue-stage' data-state={{stage.state.value}} data-test-kiln-issue-stage>
        {{stage.label}}
        {{#if stage.days}}<span class='kiln-issue-stage-days'>{{stage.days}}</span>{{/if}}
      </span>
    {{/each}}
  </dd>
</template>

/** A link to a blocker or a blocked issue, with its title and state. */
const RelatedIssue: TOC<{ Args: { row: IssueRow; onOpen: (id: string) => void } }> = <template>
  <Button @variant='link' class='kiln-issue-related-link' {{on 'click' (fn @onOpen @row.id)}}><span
      class='kiln-issue-key'
    >{{@row.display}}</span>
    {{@row.title}}
    <span class='kiln-muted'>· {{@row.stateName}}</span></Button>
</template>

/** The blockers, or the blocked issues (FR-10). */
export const RelatedIssues: TOC<{ Args: { rows: IssueRow[]; onOpen: (id: string) => void } }> =
  <template>
    <dd data-test-kiln-issue-field-value class='kiln-issue-related'>
      {{#each @rows as |other|}}
        <RelatedIssue @row={{other}} @onOpen={{@onOpen}} />
      {{else}}
        <span class='kiln-muted'>Nothing</span>
      {{/each}}
    </dd>
  </template>

/** The plan of the issue, with a link to its story stick (Tracker WI-16). */
export const PlanValue: TOC<{ Args: { project: string | null; linked: boolean } }> = <template>
  <dd data-test-kiln-issue-field-value>
    {{#if @project}}
      {{#if @linked}}
        <LinkTo
          @route='issue-stick'
          @query={{hash project=@project cycle=null}}
          class='kiln-ink-link'
          data-test-kiln-issue-plan-link
        >{{@project}}</LinkTo>
      {{else}}
        <Badge @variant='secondary'>{{@project}}</Badge>
      {{/if}}
    {{else}}
      <span class='kiln-muted'>Not in a plan</span>
    {{/if}}
  </dd>
</template>

export const FlagValue: TOC<{ Args: { flag: string | null } }> = <template>
  <dd data-test-kiln-issue-field-value>
    {{#if @flag}}
      <code class='kiln-issue-flag'>{{@flag}}</code>
    {{else}}
      <span class='kiln-muted'>No flag</span>
    {{/if}}
  </dd>
</template>

/** Accept, decline or mark an issue in triage (Tracker WI-22). */
export const TriageSection: TOC<{
  Args: {
    choices: IssueRow[]
    duplicateOf: string
    none: boolean
    onPick: (id: string) => void
    onAccept: () => void
    onDecline: () => void
    onDuplicate: () => void
  }
}> = <template>
  <section aria-label='Triage' class='kiln-issue-triage'>
    <h3 class='kiln-inspector-title'>Triage</h3>
    <div class='kiln-issue-triage-actions'>
      <Button @size='sm' {{on 'click' @onAccept}}>Accept</Button>
      <Button @variant='outline' @size='sm' {{on 'click' @onDecline}}>Decline</Button>
    </div>
    <div class='kiln-issue-triage-actions'>
      <Label for='kiln-issue-duplicate'>Duplicate of</Label>
      <NativeSelect
        id='kiln-issue-duplicate'
        @value={{@duplicateOf}}
        @onValueChange={{@onPick}}
        as |s|
      >
        <s.Option @value=''>–</s.Option>
        {{#each @choices as |other|}}
          <s.Option @value={{other.id}}>{{other.display}} {{other.title}}</s.Option>
        {{/each}}
      </NativeSelect>
      <Button @variant='outline' @size='sm' disabled={{@none}} {{on 'click' @onDuplicate}}>Mark as
        duplicate</Button>
    </div>
  </section>
</template>

export const ActivitySection: TOC<{ Args: { entries: { when: string; text: string }[] } }> =
  <template>
    <section aria-label='Activity' class='kiln-issue-activity'>
      <h3 class='kiln-inspector-title'>Activity</h3>
      <ol>
        {{#each @entries as |entry|}}
          <li data-test-kiln-issue-activity><span class='kiln-issue-when'>{{entry.when}}</span>
            <span>{{entry.text}}</span></li>
        {{/each}}
      </ol>
    </section>
  </template>

export const SubscribersSection: TOC<{
  Args: { followers: string; canSubscribe: boolean; subscribed: boolean; onToggle: () => void }
}> = <template>
  <section aria-label='Subscribers' class='kiln-issue-follow'>
    <h3 class='kiln-inspector-title'>Subscribers</h3>
    <p data-test-kiln-issue-subscribers>{{@followers}}</p>
    {{#if @canSubscribe}}
      <Button @variant='outline' @size='sm' {{on 'click' @onToggle}}>{{if
          @subscribed
          'Unsubscribe'
          'Subscribe'
        }}</Button>
    {{/if}}
  </section>
</template>

/** The links of the issue, and the form that adds one. */
export const AttachmentsSection: TOC<{
  Args: {
    links: Attachment[]
    title: string
    url: string
    onTitle: (value: string) => void
    onUrl: (value: string) => void
    onAttach: (event: Event) => void
  }
}> = <template>
  <section aria-label='Attachments' class='kiln-issue-attachments'>
    <h3 class='kiln-inspector-title'>Attachments</h3>
    <ul>
      {{#each @links as |link|}}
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
    <form class='kiln-planning-form' {{on 'submit' @onAttach}}>
      <div class='kiln-planning-field'>
        <Label for='kiln-link-title'>Link title</Label>
        <Input id='kiln-link-title' @value={{@title}} @onValueChange={{@onTitle}} />
      </div>
      <div class='kiln-planning-field'>
        <Label for='kiln-link-url'>Link URL</Label>
        <Input id='kiln-link-url' type='url' @value={{@url}} @onValueChange={{@onUrl}} />
      </div>
      <Button @variant='outline' @size='sm' type='submit'>Attach the link</Button>
    </form>
  </section>
</template>

/** The estimate: its fields or "Set an estimate", its problem, and the hint of the team (FR-25). */
export const EstimateValue: TOC<{
  Args: {
    open: boolean
    fields: TimeField[]
    onType: (field: Field, text: string) => void
    onSet: (field: Field, event: Event) => void
    onLeave: () => void
    onOpen: () => void
    problem: string
    hint?: string | undefined
  }
}> = <template>
  <dd class='kiln-issue-estimate'>
    {{#if @open}}
      <TimeFields @fields={{@fields}} @onType={{@onType}} @onSet={{@onSet}} @onLeave={{@onLeave}} />
    {{else}}
      <Button @variant='outline' @size='sm' {{on 'click' @onOpen}}>Set an estimate</Button>
    {{/if}}
    {{#if @problem}}
      <p class='kiln-issue-problem' role='alert' data-test-kiln-issue-error>{{@problem}}</p>
    {{/if}}
    {{#if @hint}}
      <p class='kiln-issue-hint' data-test-kiln-issue-hint>{{@hint}}</p>
    {{/if}}
  </dd>
</template>

export const EffectSection: TOC<{ Args: { text: string } }> = <template>
  {{#if @text}}
    <section class='kiln-inspector-card kiln-issue-effect' data-test-kiln-issue-effect>
      <h3 class='kiln-inspector-title'>Effect on the plan</h3>
      <p class='kiln-inspector-text'>{{@text}}</p>
    </section>
  {{/if}}
</template>
