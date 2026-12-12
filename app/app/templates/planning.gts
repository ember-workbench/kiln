import type { TOC } from '@ember/component/template-only'
import type { PlanningModel } from 'kiln/routes/planning'

/** Projects, cycles, triage and the inbox (Kiln Tracker WI-22). */
const PlanningTemplate: TOC<{ Args: { model: PlanningModel | null } }> = <template>
  {{#if @model}}
    <@model.Page />
  {{/if}}
</template>

export default PlanningTemplate
