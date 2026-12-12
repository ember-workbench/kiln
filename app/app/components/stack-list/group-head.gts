import type { TOC } from '@ember/component/template-only'
import { LinkTo } from '@ember/routing'
import type { Group } from '@kiln/stacks'
import InsightsLink from './insights-link.gts'
import PlanLine from './plan-line.gts'
import { groupSummary, mergeLineText } from './text.ts'

/** The owner, the name and the number of a GitHub stack, for the stack page (FR-17), or null. */
export const stackModels = (group: Group): [string, string, string] | null => {
  const number = /#stack-(\d+)$/.exec(group.key)?.[1]
  const [owner = '', name = ''] = group.repo.split('/')
  return number ? [owner, name, number] : null
}

/**
 * The head of a group in the Cards and the Graph views: the repo, the label, the merge line and
 * the plan line, and the Coder insights link of the repo (FR-23, FR-25). The label of a GitHub
 * stack opens its stack page.
 */
const GroupHead: TOC<{ Args: { group: Group } }> = <template>
  <div class='kiln-group-head'>
    <code class='kiln-repo'>{{@group.repo}}</code>
    <InsightsLink @repo={{@group.repo}} />
    <h2 class='kiln-group-label' data-test-kiln-group-label>
      {{#let (stackModels @group) as |models|}}
        {{#if models}}
          <LinkTo @route='stack' @models={{models}} data-test-kiln-stack-link>
            {{@group.label}}
          </LinkTo>
        {{else}}
          {{@group.label}}
        {{/if}}
      {{/let}}
    </h2>
    <span class='kiln-muted'>{{groupSummary @group}}</span>
    <span
      class='kiln-merge-line'
      data-ready={{if @group.mergeLine 'true'}}
      data-test-kiln-merge-line
    >{{mergeLineText @group}}</span>
    <PlanLine @group={{@group}} />
  </div>
</template>

export default GroupHead
