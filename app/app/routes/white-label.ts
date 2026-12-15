import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type LiveryService from 'kiln/services/livery'

/**
 * The White label settings (TP-8 of the three-pane plan). The form copies the livery when it
 * starts, so the route waits for the read of the team livery: else Save could write the Kiln look
 * over the livery of the team.
 */
export default class WhiteLabelRoute extends Route {
  @service declare livery: LiveryService

  override model(): Promise<void> {
    return this.livery.loading
  }
}
