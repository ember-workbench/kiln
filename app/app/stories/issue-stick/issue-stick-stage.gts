import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { PlaceMode } from '@kiln/tracker'
import IssueStick from 'kiln/components/issue-stick/index'
import { StickView } from 'kiln/enums'

interface IssueStickStageSignature {
  Args: {
    project?: string
    cycle?: string
    selected?: string
  }
}

/**
 * The story stick over the issues of the team of the story host (`withIssues`). The toolbar
 * changes the choices in fields, as the URL does in the app.
 */
export default class IssueStickStage extends Component<IssueStickStageSignature> {
  @tracked mode: PlaceMode = PlaceMode.Blockers
  @tracked lanes = 1
  @tracked view: StickView = StickView.All
  @tracked chosen: string | null | undefined = undefined

  get selected(): string | null {
    return this.chosen === undefined ? (this.args.selected ?? null) : this.chosen
  }

  setMode = (mode: PlaceMode): void => {
    this.mode = mode
  }

  setLanes = (lanes: number): void => {
    this.lanes = lanes
  }

  setView = (view: StickView): void => {
    this.view = view
  }

  select = (id: string | null): void => {
    this.chosen = id
  }

  <template>
    <div class='kiln-shell kiln-story'>
      <IssueStick
        @project={{if @project @project null}}
        @cycle={{if @cycle @cycle null}}
        @mode={{this.mode}}
        @lanes={{this.lanes}}
        @view={{this.view}}
        @selected={{this.selected}}
        @onModeChange={{this.setMode}}
        @onLanesChange={{this.setLanes}}
        @onViewChange={{this.setView}}
        @onSelect={{this.select}}
      />
    </div>
  </template>
}
