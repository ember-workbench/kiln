import ShellToolbar from 'kiln/components/shell/toolbar'
import type { TOC } from '@ember/component/template-only'
import CoderInsights from 'kiln/components/coder-insights/index'
import type { InsightsModel } from 'kiln/routes/insights'

/** The Coder insights screen of one repo (FR-23). */
const InsightsTemplate: TOC<{ Args: { model: InsightsModel | null } }> = <template>
  <ShellToolbar><span data-test-kiln-toolbar-crumb>Insights</span></ShellToolbar>
  {{#if @model}}
    <CoderInsights @repo={{@model.repo}} />
  {{/if}}
</template>

export default InsightsTemplate
