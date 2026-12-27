import Component from '@glimmer/component'
import { service } from '@ember/service'
import { LinkTo } from '@ember/routing'
import type { Group } from '@kiln/stacks'
import PlanLine from './plan-line.gts'
import type StackListService from 'kiln/services/stack-list'
import { groupPlace, mergeLineText } from './text.ts'

/** The owner, the name and the number of a GitHub stack, for the stack page (FR-17), or null. */
export const stackModels = (group: Group): [string, string, string] | null => {
  const number = /#stack-(\d+)$/.exec(group.key)?.[1]
  const [owner = '', name = ''] = group.repo.split('/')
  return number ? [owner, name, number] : null
}

/**
 * The head of a group in the Cards and the Graph views (finding 10 of the app polish): the name of
 * its plan first, then its repo and its number, the merge line and the plan line (FR-7). The name
 * of a GitHub stack opens its stack page.
 */
export default class GroupHead extends Component<{ Args: { group: Group } }> {
  @service('stack-list') declare stackList: StackListService

  get name(): string {
    return this.stackList.nameOf(this.args.group)
  }

  <template>
    <div class='kiln-group-head'>
      <h3 class='kiln-group-label' data-test-kiln-group-label>
        {{#let (stackModels @group) as |models|}}
          {{#if models}}
            <LinkTo
              @route='stack'
              @models={{models}}
              data-test-kiln-stack-link
            >{{this.name}}</LinkTo>
          {{else}}
            {{this.name}}
          {{/if}}
        {{/let}}
      </h3>
      <span class='kiln-group-place' data-test-kiln-group-place>{{groupPlace
          @group
          this.name
        }}</span>
      <span
        class='kiln-merge-line'
        data-ready={{if @group.mergeLine 'true'}}
        data-test-kiln-merge-line
      >{{mergeLineText @group}}</span>
      <PlanLine @group={{@group}} />
    </div>
  </template>
}
