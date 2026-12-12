import type { TOC } from '@ember/component/template-only'
import PolishReport from 'kiln/components/polish-report'
import type { PolishReportModel } from 'kiln/routes/polish-report'

/** The polish report of one round (FR-16). With no account, the route shows the list. */
const PolishReportTemplate: TOC<{ Args: { model: PolishReportModel | null } }> = <template>
  {{#if @model}}
    <PolishReport @model={{@model}} />
  {{/if}}
</template>

export default PolishReportTemplate
