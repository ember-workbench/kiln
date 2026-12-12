import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import type TrackerService from 'kiln/services/tracker'
import type EstimatesPage from 'kiln/components/estimates/index'

export interface EstimatesModel {
  /** The page. It loads with the route, so the start of Kiln does not load it (NFR-1). */
  Page: typeof EstimatesPage
}

/**
 * The insights of the estimates (Kiln Tracker WI-23, FR-25 and FR-26), behind the flags
 * tracker.issues and tracker.forecast. With a flag off, the route shows the issues.
 */
export default class EstimatesRoute extends Route<EstimatesModel | null> {
  @service declare flags: FlagsService
  @service declare host: HostService
  @service declare router: RouterService
  @service declare tracker: TrackerService

  override async model(): Promise<EstimatesModel | null> {
    await this.flags.loading
    const port = this.host.ready ? this.host.host?.tracker : undefined
    if (!port || !this.flags.on(Flag.Issues) || !this.flags.on(Flag.Forecast)) {
      void this.router.replaceWith('issues')
      return null
    }
    const [{ default: Page }] = await Promise.all([
      import('kiln/components/estimates/index'),
      this.tracker.open(port),
    ])
    return { Page }
  }
}
