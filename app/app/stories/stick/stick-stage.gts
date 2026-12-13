import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { PlaceMode } from '@kiln/tracker'
import type { RepoLinks } from '@kiln/stacks'
import StoryStick from 'kiln/components/story-stick/index'
import { StickView } from 'kiln/enums'
import type StackListService from 'kiln/services/stack-list'

const REPO = 'ember-workbench/ember-lattice'

interface StickStageSignature {
  Args: {
    /** The folder of the plan. Default: the template plan of Lattice. */
    plan?: string
    mode?: PlaceMode
    lanes?: number
    view?: StickView
    selected?: string
  }
}

/**
 * The story stick of the stories: a plan of ember-lattice, from the links of the seeded list. The
 * choices of the story are the first ones, and the toolbar changes them in fields, as the URL
 * does in the app.
 */
export default class StickStage extends Component<StickStageSignature> {
  @service('stack-list') declare stackList: StackListService

  @tracked chosenMode: PlaceMode | null = null
  @tracked chosenLanes: number | null = null
  @tracked chosenView: StickView | null = null
  @tracked chosenItem: string | null | undefined = undefined

  repo = REPO

  get plan(): string {
    return this.args.plan ?? '2026-12-04-template-configuration'
  }

  get links(): RepoLinks | undefined {
    return this.stackList.repoLinks.get(REPO)
  }

  get mode(): PlaceMode {
    return this.chosenMode ?? this.args.mode ?? PlaceMode.Blockers
  }

  get lanes(): number {
    return this.chosenLanes ?? this.args.lanes ?? 1
  }

  get view(): StickView {
    return this.chosenView ?? this.args.view ?? StickView.All
  }

  get selected(): string | null {
    return this.chosenItem === undefined ? (this.args.selected ?? null) : this.chosenItem
  }

  setMode = (mode: PlaceMode): void => {
    this.chosenMode = mode
  }

  setLanes = (lanes: number): void => {
    this.chosenLanes = lanes
  }

  setView = (view: StickView): void => {
    this.chosenView = view
  }

  select = (id: string | null): void => {
    this.chosenItem = id
  }

  <template>
    <div class='kiln-shell kiln-story'>
      <StoryStick
        @repo={{this.repo}}
        @plan={{this.plan}}
        @links={{this.links}}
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
