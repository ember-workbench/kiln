import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type InterviewsService from 'kiln/services/interviews'

/**
 * The interviews with Foreman (plan "Kiln, pared down", K-5). A host with no Foreman, as the PWA,
 * shows the list of stacks.
 */
export default class InterviewsRoute extends Route {
  @service declare interviews: InterviewsService
  @service declare router: RouterService

  override beforeModel(): void {
    if (this.interviews.port === null) void this.router.replaceWith('index')
  }
}
