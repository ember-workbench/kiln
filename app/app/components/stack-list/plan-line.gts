import Component from '@glimmer/component'
import { service } from '@ember/service'
import type { Group, PlanLine as Line } from '@kiln/stacks'
import type StackListService from 'kiln/services/stack-list'
import LinkOut from './link-out.gts'
import { trackerWord } from './links-text.ts'

const idsOf = (line: Line) => line.items.map(item => item.id).join(', ')

/**
 * The plan line of a group (FR-7): each PRD of its pull requests, with their work items, and the
 * project of the plan. The PRD opens its published page until the Documents tab (WI-5).
 */
export default class PlanLine extends Component<{ Args: { group: Group; inGrid?: boolean } }> {
  @service('stack-list') declare stackList: StackListService

  get lines(): Line[] {
    return this.stackList.planOf(this.args.group)
  }

  <template>
    {{#if @inGrid}}
      {{! Board Stacks: the row of a group has the plan as plain text, with no project. }}
      {{#each this.lines as |line|}}
        <span class='kiln-plan-line' data-test-kiln-plan-line>· Plan:
          {{line.prd.title}},
          {{idsOf line}}</span>
      {{/each}}
    {{else}}
      {{#each this.lines as |line|}}
        <span class='kiln-plan-line' data-test-kiln-plan-line>
          <b>Plan:</b>
          <LinkOut @url={{line.prd.url}} @text={{line.prd.title}} />
          <span>{{idsOf line}}</span>
          {{#if line.project}}
            <span aria-hidden='true'>·</span>
            <LinkOut @url={{line.project.url}} @text={{trackerWord line.project}} />
          {{/if}}
        </span>
      {{/each}}
    {{/if}}
  </template>
}
