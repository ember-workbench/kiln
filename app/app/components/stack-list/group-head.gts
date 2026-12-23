import type { TOC } from '@ember/component/template-only'
import { LinkTo } from '@ember/routing'
import type { Group } from '@kiln/stacks'
import PlanLine from './plan-line.gts'
import { groupSummary, mergeLineText } from './text.ts'

/** The owner, the name and the number of a GitHub stack, for the stack page (FR-17), or null. */
export const stackModels = (group: Group): [string, string, string] | null => {
  const number = /#stack-(\d+)$/.exec(group.key)?.[1]
  const [owner = '', name = ''] = group.repo.split('/')
  return number ? [owner, name, number] : null
}

/**
 * The head of a group in the Cards and the Graph views: one band, as the group row of board
 * Stacks has it. The label, the summary, the merge line and the plan line (FR-7). The label of a
 * GitHub stack opens its stack page. The repo header above it names the repo.
 */
const GroupHead: TOC<{ Args: { group: Group } }> = <template>
  <div class='kiln-group-head'>
    <h3 class='kiln-group-label' data-test-kiln-group-label>
      {{#let (stackModels @group) as |models|}}
        {{#if models}}
          <LinkTo @route='stack' @models={{models}} data-test-kiln-stack-link>
            {{@group.label}}
          </LinkTo>
        {{else}}
          {{@group.label}}
        {{/if}}
      {{/let}}
    </h3>
    <span class='kiln-muted'>· {{groupSummary @group}} ·</span>
    <span
      class='kiln-merge-line'
      data-ready={{if @group.mergeLine 'true'}}
      data-test-kiln-merge-line
    >{{mergeLineText @group}}</span>
    <PlanLine @group={{@group}} />
  </div>
</template>

export default GroupHead
