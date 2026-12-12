import StickPlanController from 'kiln/controllers/stick-plan'

/**
 * The Plan page keeps the choices of its story stick in the URL, as the stick page does:
 * `?mode=lanes&lanes=2&view=left&item=WI-3`.
 */
export default class PlanController extends StickPlanController {}

declare module '@ember/controller' {
  interface Registry {
    plan: PlanController
  }
}
