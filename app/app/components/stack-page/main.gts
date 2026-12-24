import type { TOC } from '@ember/component/template-only'
import { ToggleGroup } from '@ember-joinery/ember'
import type { Group, Member } from '@kiln/stacks'
import Graph from 'kiln/components/stack-list/graph'
import PrItem from 'kiln/components/stack-list/pr-item'
import RailFoot from 'kiln/components/stack-list/rail-foot'
import Tree from 'kiln/components/stack-list/tree'
import { Layout, StackView } from 'kiln/enums'

const is = (a: unknown, b: unknown) => a === b

/** The cards of the pull requests, top first, on the rail. */
const StackLadders: TOC<{ Args: { group: Group; next: Member | null } }> = <template>
  <ol class='kiln-prs'>
    {{#each @group.members key='pr.id' as |member|}}
      <PrItem @member={{member}} @group={{@group}} @current={{is member @next}} />
    {{/each}}
  </ol>
  <RailFoot @group={{@group}} />
</template>

/** The pull requests of the stack in one of the three views (FR-17). */
export const StackMain: TOC<{
  Args: {
    group: Group | null
    groups: Group[]
    title: string
    view: StackView
    onView: (value: string | string[]) => void
    next: Member | null
  }
}> = <template>
  <section
    class='kiln-stack-main'
    aria-labelledby='kiln-stack-prs'
    data-view={{@view.value}}
    data-test-kiln-stack-main
  >
    <div class='kiln-stack-main-head'>
      <h2 id='kiln-stack-prs' class='kiln-stack-h2'>The stack, top first</h2>
      <ToggleGroup
        @type='single'
        @value={{@view.value}}
        @onValueChange={{@onView}}
        @size='sm'
        class='kiln-stack-view'
        aria-label='View'
        as |g|
      >
        {{#each StackView.values as |view|}}
          <g.Item @value={{view.value}}>{{view.label}}</g.Item>
        {{/each}}
      </ToggleGroup>
    </div>
    {{#if @group}}
      {{#if (is @view StackView.Graph)}}
        <Graph @groups={{@groups}} />
      {{else if (is @view StackView.Tree)}}
        <Tree @groups={{@groups}} @label={{@title}} @layout={{Layout.Wide}} />
      {{else}}
        <StackLadders @group={{@group}} @next={{@next}} />
      {{/if}}
    {{/if}}
  </section>
</template>
