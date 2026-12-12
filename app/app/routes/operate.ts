import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type HostService from 'kiln/services/host'
import type OperateService from 'kiln/services/operate'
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
  @service declare host: HostService
  @service declare operate: OperateService
  @service declare router: RouterService

  override async model(): Promise<OperateModel | null> {
    if (!this.host.ready || !this.host.host?.kilnServer) {
      void this.router.replaceWith('index')
      return null
    }
    const [{ default: Page }] = await Promise.all([
      import('kiln/components/operate/index'),
      this.operate.load(),
    ])
    return { operate: this.operate, Page }
  }
}
