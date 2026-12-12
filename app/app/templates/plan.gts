import type { TOC } from '@ember/component/template-only'
import PlanPage from 'kiln/components/plan-page/index'
import type PlanController from 'kiln/controllers/plan'
import type { PlanModel } from 'kiln/routes/plan'

/** The Plan page of one plan (FR-19), with the choices of its story stick in the URL. */
const PlanTemplate: TOC<{ Args: { model: PlanModel | null; controller: PlanController } }> =
  <template>
    {{#if @model}}
      <PlanPage @repo={{@model.repo}} @planKey={{@model.key}} @stick={{@controller}} />
    {{/if}}
  </template>

export default PlanTemplate
