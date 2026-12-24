import type { TOC } from '@ember/component/template-only'
import { LinkTo } from '@ember/routing'
import { Badge } from '@ember-joinery/ember'
import InsightsLink from './insights-link.gts'
import LinksChips from './links-chips.gts'
import PlanLine from './plan-line.gts'
import Signal, { type SignalKind } from './signal.gts'
import { groupSummary, mergeLineText, positionOf, prModels } from './text.ts'
import type { TreeRow } from './tree-rows.ts'
import { GroupKind, type Group, type Member } from '@kiln/stacks'

const pullRequests = (count: number) => `${count} pull ${count === 1 ? 'request' : 'requests'}`

const RepoCell: TOC<{ Args: { repo: string; count: number } }> = <template>
  <span class='kiln-cell kiln-cell-repo'>
    <code class='kiln-repo'>{{@repo}}</code>
    <span class='kiln-muted'>{{pullRequests @count}}</span>
    <InsightsLink @repo={{@repo}} @inGrid={{true}} />
  </span>
</template>

const GroupCell: TOC<{ Args: { group: Group } }> = <template>
  <span class='kiln-cell kiln-cell-group'>
    {{! Board Stacks: one line for the group, with the merge line and the plan. }}
    <b class='kiln-group-label'>{{@group.label}}</b>
    <span class='kiln-muted'>· {{groupSummary @group}} ·</span>
    <span class='kiln-merge-line' data-ready={{if @group.mergeLine 'true'}}>
      {{mergeLineText @group}}
    </span>
    <PlanLine @group={{@group}} @inGrid={{true}} />
  </span>
</template>

const MemberCell: TOC<{
  Args: { member: Member; group: Group; withSignals?: boolean | undefined }
}> = <template>
  <span
    class='kiln-cell kiln-cell-pr {{if (isSingle @group) "kiln-pr-single"}}'
    data-test-kiln-pr={{if @withSignals ''}}
  >
    {{#unless (isSingle @group)}}
      <Badge @variant='secondary' class='kiln-pos'>{{positionOf @member @group}}</Badge>
    {{/unless}}
    <span class='kiln-pr-text'>
      {{! The grid has the focus: Enter on the row opens the pull request (FR-9). }}
      <LinkTo
        @route='pr'
        @models={{prModels @member.pr}}
        class='kiln-pr-title'
        tabindex='-1'
        data-test-kiln-pr-title
      >{{@member.pr.title}}</LinkTo>
      <span class='kiln-muted' data-test-kiln-pr-meta>
        <span data-test-kiln-pr-number>#{{@member.pr.number}}</span>
        ·
        <code class='kiln-tree-branch'>{{@member.pr.head}}</code>
        <LinksChips @member={{@member}} @group={{@group}} @inGrid={{true}} />
      </span>
    </span>
    {{#if @withSignals}}
      <span class='kiln-signals'>
        <Signal @member={{@member}} @kind='review' />
        <Signal @member={{@member}} @kind='checks' />
        <Signal @member={{@member}} @kind='restack' />
        <Signal @member={{@member}} @kind='state' />
      </span>
    {{/if}}
  </span>
</template>

/**
 * The first cell of a row of the Tree view: a repo, a group or a pull request. The phone layout
 * has one column: its cell of a pull request shows the signals too (`@withSignals`). The selected
 * row (board Stacks) marks its cell with `data-selected`.
 */
export const PrCell: TOC<{
  Args: {
    row: TreeRow
    withSignals?: boolean
    selected?: string | null
  }
}> = <template>
  {{#let @row as |row|}}
    <span
      class='kiln-tree-cell'
      data-selected={{if (isSelected row @selected) 'true'}}
      data-test-kiln-tree-cell
    >
      {{#if (isRepo row)}}
        <RepoCell @repo={{repoOf row}} @count={{countOf row}} />
      {{else if (isGroup row)}}
        <GroupCell @group={{groupOf row}} />
      {{else}}
        <MemberCell @member={{memberOf row}} @group={{groupOf row}} @withSignals={{@withSignals}} />
      {{/if}}
    </span>
  {{/let}}
</template>

/** A cell of a signal column: review, checks, restack or state. The ladder of a pull
 * request is on its card (FR-14), not in a column. A repo or a group has none. */
export const SignalCell: TOC<{ Args: { row: TreeRow; kind: SignalKind } }> = <template>
  {{#let (memberOf @row) as |member|}}
    {{#if member}}
      <Signal @member={{member}} @kind={{@kind}} @inTable={{true}} />
    {{/if}}
  {{/let}}
</template>

const isRepo = (row: TreeRow) => row.kind === 'repo'
const isGroup = (row: TreeRow) => row.kind === 'group'
const repoOf = (row: TreeRow) => (row.kind === 'repo' ? row.repo : '')
const countOf = (row: TreeRow) => (row.kind === 'repo' ? row.count : 0)
const groupOf = (row: TreeRow) => (row.kind === 'repo' ? undefined : row.group)!
const memberOf = (row: TreeRow) => (row.kind === 'pr' ? row.member : undefined)!
const isSingle = (group: Group) => group.kind === GroupKind.Single

const isSelected = (row: TreeRow, selected: string | null | undefined) => row.id === selected
