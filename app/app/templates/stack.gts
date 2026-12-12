import type { TOC } from '@ember/component/template-only'
import StackPage from 'kiln/components/stack-page/index'
import type { StackModel } from 'kiln/routes/stack'

/** One GitHub stack (FR-17). */
const StackTemplate: TOC<{ Args: { model: StackModel | null } }> = <template>
  {{#if @model}}
    <StackPage @repo={{@model.repo}} @number={{@model.number}} />
  {{/if}}
</template>

export default StackTemplate
