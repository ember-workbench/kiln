import Component from '@glimmer/component'
import { getOwner } from '@ember/owner'
import type PlanController from 'kiln/controllers/plan'

/** Gives a Plan page story the choices of its story stick: the controller of the route plan. */
export default class WithPlanStick extends Component<{
  Args: { item?: string }
  Blocks: { default: [PlanController] }
}> {
  get stick(): PlanController {
    const stick = getOwner(this)!.lookup('controller:plan') as PlanController
    if (this.args.item !== undefined) stick.item = this.args.item
    return stick
  }

  <template>{{yield this.stick}}</template>
}
