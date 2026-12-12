import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import type TrackerService from 'kiln/services/tracker'
import type PlanningPage from 'kiln/components/planning/index'

export interface PlanningModel {
  /** The page. It loads with the route, so the start of Kiln does not load it. */
  Page: typeof PlanningPage
}

/**
 * Projects, cycles, triage and the inbox of the team of the user (Kiln Tracker WI-22), behind
 * the flags tracker.issues and tracker.planning. With a flag off, the route shows the issues.
 */
export default class PlanningRoute extends Route<PlanningModel | null> {
  @service declare flags: FlagsService
  @service declare host: HostService
  @service declare router: RouterService
  @service declare tracker: TrackerService

  override async model(): Promise<PlanningModel | null> {
    await this.flags.loading
    const port = this.host.ready ? this.host.host?.tracker : undefined
    if (!port || !this.flags.on(Flag.Issues) || !this.flags.on(Flag.Planning)) {
      void this.router.replaceWith('issues')
      return null
    }
    const [{ default: Page }] = await Promise.all([
      import('kiln/components/planning/index'),
      this.tracker.open(port),
    ])
    return { Page }
  }
}
