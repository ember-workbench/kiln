import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type Interviews from 'kiln/components/interviews/index'
import type InterviewsService from 'kiln/services/interviews'

export interface InterviewsModel {
  /** The page of the interviews. It loads with the route, so the start of Kiln does not load it. */
  Page: typeof Interviews
}

/**
 * The interviews with Foreman (plan "Kiln, pared down", K-5). A host with no Foreman, as the PWA,
 * shows the list of stacks.
 */
export default class InterviewsRoute extends Route<InterviewsModel | null> {
  @service declare interviews: InterviewsService
  @service declare router: RouterService

  override async model(): Promise<InterviewsModel | null> {
    if (this.interviews.port === null) {
      void this.router.replaceWith('index')
      return null
    }
    const { default: Page } = await import('kiln/components/interviews/index')
    return { Page }
  }
}
