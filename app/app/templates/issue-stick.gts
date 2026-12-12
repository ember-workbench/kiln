import type { TOC } from '@ember/component/template-only'
import type IssueStickController from 'kiln/controllers/issue-stick'
import type { IssueStickModel } from 'kiln/routes/issue-stick'

/** The story stick over issues (Kiln Tracker WI-16). With a flag off, the route shows the list. */
const IssueStickTemplate: TOC<{
  Args: { model: IssueStickModel | null; controller: IssueStickController }
}> = <template>
  {{#if @model}}
    <@model.Page
      @project={{@controller.project}}
      @cycle={{@controller.cycle}}
      @mode={{@controller.placeMode}}
      @lanes={{@controller.laneCount}}
      @view={{@controller.shown}}
      @selected={{@controller.item}}
      @onModeChange={{@controller.setMode}}
      @onLanesChange={{@controller.setLanes}}
      @onViewChange={{@controller.setView}}
      @onSelect={{@controller.select}}
    />
  {{/if}}
</template>

export default IssueStickTemplate
