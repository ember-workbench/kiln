import ShellToolbar from 'kiln/components/shell/toolbar'
import type { TOC } from '@ember/component/template-only'
import { Breadcrumb } from '@ember-joinery/ember'
import CoderInsights from 'kiln/components/coder-insights/index'
import type { InsightsModel } from 'kiln/routes/insights'

/** The Coder insights screen of one repo (FR-23). */
const InsightsTemplate: TOC<{ Args: { model: InsightsModel | null } }> = <template>
  {{! The crumbs of board Main: the repo, then the page. The centre keeps the one title. }}
  <ShellToolbar><Breadcrumb class='kiln-crumbs' as |b|>
      <b.List>
        {{#if @model}}
          <b.Item data-test-kiln-toolbar-crumb>{{@model.repo}}</b.Item>
          <b.Separator>/</b.Separator>
        {{/if}}
        <b.Item data-test-kiln-toolbar-crumb><b.Page>Insights</b.Page></b.Item>
      </b.List>
    </Breadcrumb></ShellToolbar>
  {{#if @model}}
    <CoderInsights @repo={{@model.repo}} />
  {{/if}}
</template>

export default InsightsTemplate
