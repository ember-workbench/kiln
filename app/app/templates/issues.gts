import type { TOC } from '@ember/component/template-only'
import type { IssuesModel } from 'kiln/routes/issues'

/** The issues (Kiln Tracker WI-13). With the flag off, the route shows the list. */
const IssuesTemplate: TOC<{ Args: { model: IssuesModel | null } }> = <template>
  {{#if @model}}
    <@model.Page />
  {{/if}}
</template>

export default IssuesTemplate
