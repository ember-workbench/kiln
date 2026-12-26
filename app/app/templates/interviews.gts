import type { TOC } from '@ember/component/template-only'
import type { InterviewsModel } from 'kiln/routes/interviews'

// The interviews with Foreman (plan "Kiln, pared down", K-5): the form and the list.
const InterviewsTemplate: TOC<{ Args: { model: InterviewsModel | null } }> = <template>
  {{#if @model}}<@model.Page />{{/if}}
</template>

export default InterviewsTemplate
