import type { TOC } from '@ember/component/template-only'
import type { InterviewModel } from 'kiln/routes/interview'

// One interview with Foreman (plan "Kiln, pared down", K-5).
const InterviewTemplate: TOC<{ Args: { model: InterviewModel | null } }> = <template>
  {{#if @model}}<@model.Page @interview={{@model.interview}} />{{/if}}
</template>

export default InterviewTemplate
