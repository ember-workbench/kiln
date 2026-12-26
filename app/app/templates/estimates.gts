import ShellToolbar from 'kiln/components/shell/toolbar'
import type { TOC } from '@ember/component/template-only'
import type EstimatesController from 'kiln/controllers/estimates'
import type { EstimatesModel } from 'kiln/routes/estimates'

/** The insights of the estimates (Kiln Tracker WI-23). With a flag off, the route shows the issues. */
const EstimatesTemplate: TOC<{
  Args: { model: EstimatesModel | null; controller: EstimatesController }
}> = <template>
  <ShellToolbar><h1 data-test-kiln-title>Insights</h1></ShellToolbar>
  {{#if @model}}
    <@model.Page @project={{@controller.project}} @onProjectChange={{@controller.setProject}} />
  {{/if}}
</template>

export default EstimatesTemplate
