import Controller from '@ember/controller'
import { tracked } from '@glimmer/tracking'

/** The project of the insights is in the URL: `?project=Reporter`. No project is the team. */
export default class EstimatesController extends Controller {
  override queryParams = ['project']

  @tracked project: string | null = null

  setProject = (project: string | null): void => {
    this.project = project
  }
}

declare module '@ember/controller' {
  interface Registry {
    estimates: EstimatesController
  }
}
