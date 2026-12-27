import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import type StackListService from 'kiln/services/stack-list'
import InsightsLink from './insights-link.gts'
import LinksChips from './links-chips.gts'
import Rail from './rail.gts'
import Signal, { type SignalKind } from './signal.gts'
import { groupPlace, positionOf, prModels } from './text.ts'
import type { TreeRow } from './tree-rows.ts'
import { GroupKind, StateSignal, type Group, type Member } from '@kiln/stacks'

const RepoCell: TOC<{ Args: { repo: string } }> = <template>
  <span class='kiln-cell kiln-cell-group'>
    <b class='kiln-group-label'>Not in a stack</b>
    <span class='kiln-group-place'>{{repoName @repo}}</span>
    <InsightsLink @repo={{@repo}} @inGrid={{true}} />
  </span>
</template>

/**
 * The row of a group (finding 10 of the app polish): the name of its plan first, then its repo and
 * its number. The panel has the merge line and the work items.
 */
class GroupCell extends Component<{ Args: { group: Group } }> {
  @service('stack-list') declare stackList: StackListService

  get name(): string {
    return this.stackList.nameOf(this.args.group)
  }

  <template>
    <span class='kiln-cell kiln-cell-group'>
      <b class='kiln-group-label'>{{this.name}}</b>
      <span class='kiln-group-place'>{{groupPlace @group this.name}}</span>
    </span>
  </template>
}

/** Draft or Conflicts after the title. Ready is the normal state, so it has no word. */
const StateWord: TOC<{ Args: { member: Member } }> = <template>
  {{#let @member.signals.state as |state|}}
    {{#unless (isReady state)}}
      <span
        class='kiln-pr-state'
        data-value={{state.value}}
        data-test-kiln-pr-state
      >{{state.word}}</span>
    {{/unless}}
  {{/let}}
</template>

const MemberCell: TOC<{
  Args: { member: Member; group: Group; withSignals?: boolean | undefined }
}> = <template>
  <span class='kiln-cell kiln-cell-pr' data-test-kiln-pr={{if @withSignals ''}}>
    <Rail @member={{@member}} @group={{@group}} />
    <span class='kiln-pr-text'>
      <span class='kiln-pr-line'>
        {{! The grid has the focus: Enter on the row opens the pull request (FR-9). }}
        <LinkTo
          @route='pr'
          @models={{prModels @member.pr}}
          class='kiln-pr-title'
          tabindex='-1'
          data-test-kiln-pr-title
        >{{@member.pr.title}}</LinkTo>
        <StateWord @member={{@member}} />
      </span>
      <span class='kiln-pr-meta-line' data-test-kiln-pr-meta><span
          data-test-kiln-pr-number
        >#{{@member.pr.number}}</span><LinksChips
          @member={{@member}}
          @group={{@group}}
          @inGrid={{true}}
        />{{#unless (isSingle @group)}}<span class='kiln-sr-only'>,
            {{placeOf @member @group}}</span>{{/unless}}</span>
      {{#if @withSignals}}
        <span class='kiln-signals'>
          <Signal @member={{@member}} @kind='review' />
          <Signal @member={{@member}} @kind='checks' />
          <Signal @member={{@member}} @kind='restack' />
        </span>
      {{/if}}
    </span>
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
        <RepoCell @repo={{repoOf row}} />
      {{else if (isGroup row)}}
        <GroupCell @group={{groupOf row}} />
      {{else}}
        <MemberCell @member={{memberOf row}} @group={{groupOf row}} @withSignals={{@withSignals}} />
      {{/if}}
    </span>
  {{/let}}
</template>

/** A cell of a signal column: review, checks or restack. The ladder of a pull
 * request is on its card (FR-14), not in a column. A repo or a group has none. */
export const SignalCell: TOC<{ Args: { row: TreeRow; kind: SignalKind } }> = <template>
  {{#let (memberOf @row) as |member|}}
    {{#if member}}
      <Signal @member={{member}} @kind={{@kind}} />
    {{/if}}
  {{/let}}
</template>

const isRepo = (row: TreeRow) => row.kind === 'repo'
const isGroup = (row: TreeRow) => row.kind === 'group'
const repoOf = (row: TreeRow) => (row.kind === 'repo' ? row.repo : '')
const groupOf = (row: TreeRow) => (row.kind === 'repo' ? undefined : row.group)!
const memberOf = (row: TreeRow) => (row.kind === 'pr' ? row.member : undefined)!
const repoName = (repo: string) => repo.split('/').at(-1) ?? repo
const isReady = (state: StateSignal) => state === StateSignal.Open
/** "3 of 4", for a screen reader: the rail shows the place to the eye. */
const placeOf = (member: Member, group: Group) => positionOf(member, group).replace('/', ' of ')
const isSingle = (group: Group) => group.kind === GroupKind.Single

const isSelected = (row: TreeRow, selected: string | null | undefined) => row.id === selected
