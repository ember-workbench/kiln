import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type InterviewPage from 'kiln/components/interviews/page'
import type { default as InterviewsService, Interview } from 'kiln/services/interviews'

export interface InterviewModel {
  /** The page of an interview, with the chat of Foreman. It loads with the route. */
  Page: typeof InterviewPage
  interview: Interview
}

/**
 * One interview with Foreman (plan "Kiln, pared down", K-5). Kiln holds an interview only while
 * it runs, so an ID that it does not hold opens the list of interviews.
 */
export default class InterviewRoute extends Route<InterviewModel | null> {
  @service declare interviews: InterviewsService
  @service declare router: RouterService

  override async model({ id }: { id: string }): Promise<InterviewModel | null> {
    const interview = this.interviews.find(id)
    if (interview === null) {
      void this.router.replaceWith('interviews')
      return null
    }
    const { default: Page } = await import('kiln/components/interviews/page')
    return { Page, interview }
  }
}
