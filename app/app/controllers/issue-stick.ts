import { tracked } from '@glimmer/tracking'
import StickPlanController from 'kiln/controllers/stick-plan'

/**
 * The choices of the story stick over issues are in the URL, as the stick of a plan has them,
 * with the project or the cycle: `?project=Playwright%20driver&item=HAR-62`.
 */
export default class IssueStickController extends StickPlanController {
  override queryParams = ['project', 'cycle', 'mode', 'lanes', 'view', 'item']

  @tracked project: string | null = null
  @tracked cycle: string | null = null
}

declare module '@ember/controller' {
  interface Registry {
    'issue-stick': IssueStickController
  }
}
