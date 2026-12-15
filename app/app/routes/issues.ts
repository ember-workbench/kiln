import Route from '@ember/routing/route'
import { waitForPromise } from '@ember/test-waiters'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import type TrackerService from 'kiln/services/tracker'
import type IssuesPage from 'kiln/components/issues/index'

export interface IssuesModel {
  /** The page of the issues. It loads with the route, so the start of Kiln does not load it. */
  Page: typeof IssuesPage
}

/**
 * The issues of the team of the user (Kiln Tracker WI-13), behind the flag tracker.issues. The
 * host opens the team room and its local copy. With the flag off, or a host with no tracker,
 * the route shows the list.
 */
export default class IssuesRoute extends Route<IssuesModel | null> {
  @service declare flags: FlagsService
  @service declare host: HostService
  @service declare router: RouterService
  @service declare tracker: TrackerService

  override async model(): Promise<IssuesModel | null> {
    await this.flags.loading
    const port = this.host.ready ? this.host.host?.tracker : undefined
    if (!port || !this.flags.on(Flag.Issues)) {
      void this.router.replaceWith('index')
      return null
    }
    // The page shows skeleton rows until the team room opens (board Loading A).
    void waitForPromise(this.tracker.open(port)).catch(() => {
      // The page says that the server does not answer.
      this.tracker.unreachable = true
    })
    const { default: Page } = await import('kiln/components/issues/index')
    return { Page }
  }
}
