import Controller from '@ember/controller'
import { tracked } from '@glimmer/tracking'
import { PlaceMode } from '@kiln/tracker'
import { StickView } from 'kiln/enums'

/** The lanes of the main team in the lane mode (Kiln Tracker FR-4): 1 to 3. */
export const LANE_CHOICES = [1, 2, 3] as const

/**
 * The choices of the story stick are in the URL: `?mode=lanes&lanes=2&view=left&item=WI-7`. An
 * unknown value shows the first choice.
 */
export default class StickPlanController extends Controller {
  queryParams = ['mode', 'lanes', 'view', 'item']

  @tracked mode: string = PlaceMode.Blockers.value
  @tracked lanes: number = 1
  @tracked view: string = StickView.All.value
  @tracked item: string | null = null

  get placeMode(): PlaceMode {
    return PlaceMode.valueFor(this.mode) ?? PlaceMode.Blockers
  }

  get laneCount(): number {
    const lanes = Number(this.lanes)
    return (LANE_CHOICES as readonly number[]).includes(lanes) ? lanes : 1
  }

  get shown(): StickView {
    return StickView.valueFor(this.view) ?? StickView.All
  }

  setMode = (mode: PlaceMode): void => {
    this.mode = mode.value
  }

  setLanes = (lanes: number): void => {
    this.lanes = lanes
  }

  setView = (view: StickView): void => {
    this.view = view.value
  }

  select = (id: string | null): void => {
    this.item = id
  }
}

declare module '@ember/controller' {
  interface Registry {
    'stick-plan': StickPlanController
  }
}
