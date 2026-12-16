import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type { default as InterviewsService, Interview } from 'kiln/services/interviews'

/**
 * One interview with Foreman (plan "Kiln, pared down", K-5). Kiln holds an interview only while
 * it runs, so an ID that it does not hold opens the list of interviews.
 */
export default class InterviewRoute extends Route<Interview | null> {
  @service declare interviews: InterviewsService
  @service declare router: RouterService

  override model({ id }: { id: string }): Interview | null {
    const interview = this.interviews.find(id)
    if (interview === null) void this.router.replaceWith('interviews')
    return interview
  }
}
