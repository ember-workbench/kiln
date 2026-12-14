import ShellToolbar from 'kiln/components/shell/toolbar'
import type { TOC } from '@ember/component/template-only'
import StickPlans from 'kiln/components/story-stick/plans'
import type StackListService from 'kiln/services/stack-list'

/** The plans of the repos of the list (FR-19). Each one opens its Plan page. */
const PlansTemplate: TOC<{ Args: { model: StackListService | null } }> = <template>
  <ShellToolbar><h1 data-test-kiln-title>Plans</h1></ShellToolbar>
  {{#if @model}}
    <StickPlans @repoLinks={{@model.repoLinks}} @route='plan' />
  {{/if}}
</template>

export default PlansTemplate
