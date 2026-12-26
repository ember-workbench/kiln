import type { TOC } from '@ember/component/template-only'
import { Avatar, Badge } from '@ember-joinery/ember'
import type { IssueRow } from '@kiln/tracker-docs'
import { PRIORITY, times } from './text.ts'

const eq = (a: unknown, b: unknown) => a === b
const initial = (login: string) => login.charAt(0).toUpperCase()
// shortcut: an issue keeps its assignee as a login, so an agent shows by the prefix agent-. Use the
// kind of the actor when the document keeps it for an assignee.
const isAgent = (login: string) => login.startsWith('agent-')
const prio = (row: IssueRow) => PRIORITY.get(row.priority) ?? null

const PriorityMark: TOC<{ Args: { row: IssueRow } }> = <template>
  {{#let (prio @row) as |p|}}
    {{#if p}}
      <span class='kiln-issue-prio' data-priority={{@row.priority.value}}><span
          aria-hidden='true'
        >{{p.mark}}</span>
        <span class='kiln-sr-only'>{{p.name}}</span></span>
    {{/if}}
  {{/let}}
</template>

const Assignee: TOC<{ Args: { login: string | null } }> = <template>
  {{#if @login}}
    <Avatar
      @size='sm'
      class='kiln-issue-avatar'
      data-agent={{if (isAgent @login) 'true' 'false'}}
      aria-hidden='true'
      as |a|
    >
      <a.Fallback>{{initial @login}}</a.Fallback>
    </Avatar>
    <span class='kiln-sr-only'>Assignee: {{@login}}</span>
  {{else}}
    <span class='kiln-issue-avatar kiln-issue-nobody' aria-hidden='true'>–</span>
    <span class='kiln-sr-only'>No assignee</span>
  {{/if}}
</template>

/** One issue in a row of the list or on a card of the board. */
const IssueLine: TOC<{ Args: { row: IssueRow; peers: string[] } }> = <template>
  <div class='kiln-issue-row' data-test-kiln-issue-row>
    <PriorityMark @row={{@row}} />
    <span class='kiln-issue-key'>{{@row.display}}</span>
    <span class='kiln-issue-title'>{{@row.title}}</span>
    {{#let (times @row.estimate) as |pt|}}
      <Badge @variant='outline' class='kiln-issue-points' data-empty={{if pt.range 'false' 'true'}}>
        <strong>{{pt.median}}</strong>
        {{pt.range}}
      </Badge>
    {{/let}}
    <Assignee @login={{@row.assignee}} />
    {{! FR-31: each other person who has the issue open now. }}
    {{#each @peers as |login|}}
      {{! The assignee has an avatar already: the board shows one. }}
      {{#unless (eq login @row.assignee)}}
        <Avatar @size='sm' class='kiln-issue-avatar kiln-issue-peer' aria-hidden='true' as |a|>
          <a.Fallback>{{initial login}}</a.Fallback>
        </Avatar>
      {{/unless}}
      <span class='kiln-sr-only'>Open now: {{login}}</span>
    {{/each}}
  </div>
</template>

export default IssueLine
