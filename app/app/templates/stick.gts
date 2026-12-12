import type { TOC } from '@ember/component/template-only'
import StickPlans from 'kiln/components/story-stick/plans'
import type StackListService from 'kiln/services/stack-list'

/** The plans of the story stick (Kiln Tracker FR-7). With the flag off, the route shows the list. */
const StickTemplate: TOC<{ Args: { model: StackListService | null } }> = <template>
  {{#if @model}}
    <StickPlans @repoLinks={{@model.repoLinks}} />
  {{/if}}
</template>

export default StickTemplate
