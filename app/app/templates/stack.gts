import type { TOC } from '@ember/component/template-only'
import StackPage from 'kiln/components/stack-page/index'
import type StackController from 'kiln/controllers/stack'
import type { StackModel } from 'kiln/routes/stack'

/** One GitHub stack (FR-17). The view of the stack is in the URL. */
const StackTemplate: TOC<{ Args: { model: StackModel | null; controller: StackController } }> =
  <template>
    {{#if @model}}
      <StackPage
        @repo={{@model.repo}}
        @number={{@model.number}}
        @view={{@controller.shown}}
        @onView={{@controller.setView}}
      />
    {{/if}}
  </template>

export default StackTemplate
