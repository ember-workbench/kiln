import Controller from '@ember/controller'
import { tracked } from '@glimmer/tracking'
import { StackView } from 'kiln/enums'

/** The view of the stack is in the URL (board Main): `?view=tree`. An unknown value shows Ladders. */
export default class StackController extends Controller {
  queryParams = ['view']

  @tracked view: string = StackView.Ladders.value

  get shown(): StackView {
    return StackView.valueFor(this.view) ?? StackView.Ladders
  }

  setView = (view: StackView): void => {
    this.view = view.value
  }
}

declare module '@ember/controller' {
  interface Registry {
    stack: StackController
  }
}
