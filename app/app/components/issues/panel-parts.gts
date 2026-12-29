import type { TOC } from '@ember/component/template-only'
import { array, concat, fn, hash } from '@ember/helper'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { Avatar, Badge, Button, Icon } from '@ember-joinery/ember'
import type { Attachment, IssueRow, StageMark } from '@kiln/tracker-docs'
import { Copy, Plus, X, type IconNode } from 'lucide'
import InlineEdit, { type Part, type Values } from './inline-edit.gts'
import RepoLinks from './repo-links.gts'
import type { Choice } from './select-field.gts'

const isEmpty = (rows: readonly unknown[]) => rows.length === 0
const addRelated = (name: string, add: (id: string) => string, values: Values) =>
  add(values[name] ?? '')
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

/** A field of the panel: its name, and its value that a person edits in place. */
export const EditRow: TOC<{
  Args: {
    name: string
    parts: readonly Part[]
    onSave: (values: Values) => string
    /** True when the issue has no value: the words are quiet. */
    empty?: boolean
    action?: string
    icon?: IconNode
  }
  Blocks: { default: [] }
}> = <template>
  <dt data-test-kiln-issue-field-name>{{@name}}</dt>
  <dd
    class='kiln-issue-value'
    data-linked={{if @action 'true'}}
    data-empty={{if @empty 'true'}}
    data-test-kiln-issue-field-value
  >
    <InlineEdit
      @name={{@name}}
      @parts={{@parts}}
      @onSave={{@onSave}}
      @action={{@action}}
      @icon={{@icon}}
    >{{yield}}</InlineEdit>
  </dd>
</template>

/** The three times of the estimate in one editor (FR-5, FR-9), and the hint of the team (FR-25). */
export const EstimateRow: TOC<{
  Args: {
    parts: readonly Part[]
    onSave: (values: Values) => string
    empty: boolean
    hint: string | undefined
  }
}> = <template>
  <dt>Estimate</dt>
  <dd class='kiln-issue-value' data-empty={{if @empty 'true'}}>
    <InlineEdit @name='Estimate' @parts={{@parts}} @onSave={{@onSave}}>
      {{#if @empty}}
        No estimate
      {{else}}
        <span class='kiln-issue-times'>
          {{#each @parts key='name' as |part|}}
            <span class='kiln-issue-time'>
              <span class='kiln-muted'>{{part.name}}</span>
              <span class='kiln-issue-time-days'><span
                  data-test-kiln-issue-time
                >{{part.value}}</span>{{if part.value ' d' '–'}}</span>
            </span>
          {{/each}}
        </span>
      {{/if}}
    </InlineEdit>
    {{#if @hint}}
      <p class='kiln-issue-hint' data-test-kiln-issue-hint>{{@hint}}</p>
    {{/if}}
  </dd>
</template>

/** The stages up to Live (FR-11). */
export const StageList: TOC<{
  Args: { stages: { label: string; state: StageMark; days: string }[] }
}> = <template>
  <section aria-label='Stages' class='kiln-issue-section'>
    <h3 class='kiln-inspector-title'>Stages</h3>
    <ol class='kiln-issue-stages'>
      {{#each @stages as |stage|}}
        <li class='kiln-issue-stage' data-state={{stage.state.value}} data-test-kiln-issue-stage>
          <span>{{stage.label}}</span>
          {{#if stage.days}}<span class='kiln-issue-stage-days'>{{stage.days}}</span>{{/if}}
        </li>
      {{/each}}
    </ol>
  </section>
</template>

/** A link to a blocker or a blocked issue, with its title and state. */
const RelatedIssue: TOC<{ Args: { row: IssueRow; onOpen: (id: string) => void } }> = <template>
  <Button @variant='link' class='kiln-issue-related-link' {{on 'click' (fn @onOpen @row.id)}}><span
      class='kiln-issue-key'
    >{{@row.display}}</span>
    {{@row.title}}
    <span class='kiln-muted'>· {{@row.stateName}}</span></Button>
</template>

/** The blockers, or the blocked issues (FR-10), each with a button that removes the relation. */
export const RelatedRow: TOC<{
  Args: {
    name: string
    rows: IssueRow[]
    choices: Choice[]
    onOpen: (id: string) => void
    onAdd: (id: string) => string
    onRemove: (id: string) => void
  }
}> = <template>
  <EditRow
    @name={{@name}}
    @parts={{array (hash name=@name value='' choices=@choices blank='Choose an issue')}}
    @onSave={{fn addRelated @name @onAdd}}
    @empty={{isEmpty @rows}}
    @action={{concat 'Add to ' @name}}
    @icon={{Plus}}
  >
    <span class='kiln-issue-related'>
      {{#each @rows key='id' as |other|}}
        <span class='kiln-issue-related-row'>
          <RelatedIssue @row={{other}} @onOpen={{@onOpen}} />
          <Button
            type='button'
            @variant='ghost'
            @size='icon-sm'
            class='kiln-edit-action'
            aria-label={{concat 'Remove ' other.display}}
            {{on 'click' (fn @onRemove other.id)}}
          ><Icon @icon={{X}} @size={{14}} /></Button>
        </span>
      {{else}}
        Nothing
      {{/each}}
    </span>
  </EditRow>
</template>

/** The project of the issue, with a link to its story stick (Tracker WI-16), and its repos. */
export const ProjectValue: TOC<{
  Args: { project: string; linked: boolean; repos: readonly string[] }
}> = <template>
  <span class='kiln-issue-related'>
    {{#if @linked}}
      <span><LinkTo
          @route='issue-stick'
          @query={{hash project=@project cycle=null}}
          class='kiln-ink-link'
          data-test-kiln-issue-plan-link
        >{{@project}}</LinkTo></span>
    {{else}}
      <span>{{@project}}</span>
    {{/if}}
    {{#if @repos.length}}<RepoLinks @repos={{@repos}} />{{/if}}
  </span>
</template>

/** Accept, decline or mark an issue in triage (Tracker WI-22). */
export const TriageSection: TOC<{
  Args: {
    choices: Choice[]
    onAccept: () => void
    onDecline: () => void
    onDuplicate: (values: Values) => string
  }
}> = <template>
  <section aria-label='Triage' class='kiln-issue-triage'>
    <p>This issue waits in triage. Accept it to put it in Backlog on the board.</p>
    <div class='kiln-issue-triage-actions'>
      <Button type='button' @variant='outline' @size='sm' {{on 'click' @onAccept}}>Accept</Button>
      <Button type='button' @variant='ghost' @size='sm' {{on 'click' @onDecline}}>Decline</Button>
      <InlineEdit
        @name='Duplicate'
        @parts={{array
          (hash name='Duplicate of' value='' choices=@choices blank='Choose an issue')
        }}
        @onSave={{@onDuplicate}}
        @action='Mark as duplicate'
        @text='Mark as duplicate'
        @icon={{Copy}}
      />
    </div>
  </section>
</template>

export const ActivitySection: TOC<{ Args: { entries: { when: string; text: string }[] } }> =
  <template>
    <section aria-label='Activity' class='kiln-issue-section kiln-issue-activity'>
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
  <section aria-label='Subscribers' class='kiln-issue-section kiln-issue-follow'>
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

/** The links of the issue. "Add a link" opens the form. */
export const AttachmentsSection: TOC<{
  Args: { links: Attachment[]; onAttach: (values: Values) => string }
}> = <template>
  <section aria-label='Attachments' class='kiln-issue-section kiln-issue-attachments'>
    <h3 class='kiln-inspector-title'>Attachments</h3>
    {{#if @links.length}}
      <ul>
        {{#each @links key='id' as |link|}}
          <li><a
              href={{link.url}}
              target='_blank'
              rel='noopener noreferrer'
              data-test-kiln-issue-attachment
            >{{link.title}}</a></li>
        {{/each}}
      </ul>
    {{/if}}
    <InlineEdit
      @name='Link'
      @parts={{array (hash name='Link title' value='') (hash name='Link URL' value='' type='url')}}
      @onSave={{@onAttach}}
      @action='Add a link'
      @text='Add a link'
      @icon={{Plus}}
    />
  </section>
</template>

export const EffectSection: TOC<{ Args: { text: string } }> = <template>
  {{#if @text}}
    <section class='kiln-inspector-card kiln-issue-effect' data-test-kiln-issue-effect>
      <h3 class='kiln-inspector-title'>Effect on the plan</h3>
      <p class='kiln-inspector-text'>{{@text}}</p>
    </section>
  {{/if}}
</template>
