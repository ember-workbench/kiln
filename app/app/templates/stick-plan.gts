import ShellToolbar from 'kiln/components/shell/toolbar'
import Component from '@glimmer/component'
import { service } from '@ember/service'
import StoryStick from 'kiln/components/story-stick/index'
import type StickPlanController from 'kiln/controllers/stick-plan'
import type { StickPlanModel } from 'kiln/routes/stick-plan'
import type StackListService from 'kiln/services/stack-list'
import type { RepoLinks } from '@kiln/stacks'

/** The story stick of one plan (Kiln Tracker FR-7), with its choices in the URL. */
export default class StickPlanTemplate extends Component<{
  Args: { model: StickPlanModel | null; controller: StickPlanController }
}> {
  @service('stack-list') declare stackList: StackListService

  get links(): RepoLinks | undefined {
    return this.args.model ? this.stackList.repoLinks.get(this.args.model.repo) : undefined
  }

  <template>
    <ShellToolbar><h1 id='kiln-stick-title' data-test-kiln-title>Story stick</h1></ShellToolbar>
    {{#if @model}}
      <StoryStick
        @repo={{@model.repo}}
        @plan={{@model.plan}}
        @links={{this.links}}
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
}
