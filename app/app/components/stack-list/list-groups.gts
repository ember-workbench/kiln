import type { TOC } from '@ember/component/template-only'
import { Empty } from '@ember-joinery/ember'
import type { Group } from '@kiln/stacks'
import type StackListService from 'kiln/services/stack-list'
import { View, type Layout } from 'kiln/enums'
import Cards from './cards.gts'
import Graph from './graph.gts'
import Tree from './tree.gts'

const is = (a: View, b: View) => a === b
type Kind = StackListService['kind']
const isReviews = (kind: Kind) => kind === 'review-requests'
const isInbox = (kind: Kind) => kind === 'inbox'

/** The groups of the list in one of the three views (FR-6). */
export const ListGroups: TOC<{
  Args: {
    groups: Group[]
    view: View
    label: string
    layout: Layout
    selected: string | undefined
    onSelect: (row: string, group: Group) => void
  }
}> = <template>
  {{#if (is @view View.Cards)}}
    <Cards @groups={{@groups}} />
  {{else if (is @view View.Graph)}}
    <Graph @groups={{@groups}} />
  {{else}}
    <Tree
      @groups={{@groups}}
      @label={{@label}}
      @layout={{@layout}}
      @selected={{@selected}}
      @onSelect={{@onSelect}}
    />
  {{/if}}
</template>

/** The words of a list with no pull request. */
export const ListEmpty: TOC<{ Args: { kind: Kind } }> = <template>
  <Empty class='kiln-empty' data-test-kiln-list-empty as |e|>
    <e.Header>
      {{#if (isReviews @kind)}}
        <e.Title>No pull request asks for your review</e.Title>
        <e.Description>Kiln shows each open pull request that asks for your review on GitHub.</e.Description>
      {{else if (isInbox @kind)}}
        <e.Title>Nothing waits for you</e.Title>
        <e.Description>Kiln shows each open pull request of others that names you: an assignment, a
          mention or a comment.</e.Description>
      {{else}}
        <e.Title>You have no open pull requests</e.Title>
        <e.Description>Kiln shows each pull request that you open on GitHub.</e.Description>
      {{/if}}
    </e.Header>
  </Empty>
</template>
