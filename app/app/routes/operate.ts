import Route from '@ember/routing/route'
import { service } from '@ember/service'
import { waitForPromise } from '@ember/test-waiters'
import type RouterService from '@ember/routing/router-service'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import type OperateService from 'kiln/services/operate'
import type TrackerService from 'kiln/services/tracker'
import type OperatePage from 'kiln/components/operate/index'

export interface OperateModel {
  operate: OperateService
  /** The page of Operate. It loads with the route, so the start of Kiln does not load it (NFR-1). */
  Page: typeof OperatePage
}

/**
 * Operate (Kiln Tracker FR-3). The flag tracker.operate shows the item in the bar. The route
 * itself asks the server, which decides: an owner sees the flags, another user sees "Owners
 * only" (FR-3), also when Benchdog has the flag on for the owners only. With no account or no
 * Kiln server, the page shows the list.
 */
export default class OperateRoute extends Route<OperateModel | null> {
  @service declare flags: FlagsService
  @service declare host: HostService
  @service declare operate: OperateService
  @service declare router: RouterService
  @service declare tracker: TrackerService

  override async model(): Promise<OperateModel | null> {
    if (!this.host.ready || !this.host.host?.kilnServer) {
      void this.router.replaceWith('index')
      return null
    }
    // The page shows skeleton rows until the Kiln server answers (board Loading A).
    void this.operate.load()
    const { default: Page } = await import('kiln/components/operate/index')
    // The inspector names the issue of a flag: it needs the team, but the page does not wait.
    const port = this.host.host?.tracker
    if (port && this.flags.on(Flag.Issues) && this.tracker.source === null)
      void waitForPromise(this.tracker.open(port))
    return { operate: this.operate, Page }
  }
}
