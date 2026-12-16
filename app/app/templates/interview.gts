import type { TOC } from '@ember/component/template-only'
import InterviewPage from 'kiln/components/interviews/page'
import type { Interview } from 'kiln/services/interviews'

// One interview with Foreman (plan "Kiln, pared down", K-5).
const InterviewTemplate: TOC<{ Args: { model: Interview | null } }> = <template>
  {{#if @model}}<InterviewPage @interview={{@model}} />{{/if}}
</template>

export default InterviewTemplate
