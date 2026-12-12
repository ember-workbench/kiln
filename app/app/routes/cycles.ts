import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { Flag } from 'kiln/enums'
import type CyclesService from 'kiln/services/cycles'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import type CyclesPage from 'kiln/components/cycles/index'

export interface CyclesModel {
  cycles: CyclesService
  /** The page. It loads with the route, so the start of Kiln does not load it (NFR-1). */
  Page: typeof CyclesPage
}

/**
 * The feature cycles in Insights (Kiln Tracker WI-32), behind the flag tracker.cycles. With the
 * flag off, no account or no Kiln server, the route shows the list.
 */
export default class CyclesRoute extends Route<CyclesModel | null> {
  @service declare cycles: CyclesService
  @service declare flags: FlagsService
  @service declare host: HostService
  @service declare router: RouterService

  override async model(): Promise<CyclesModel | null> {
    await this.flags.loading
    if (!this.host.ready || !this.host.host?.kilnServer || !this.flags.on(Flag.Cycles)) {
      void this.router.replaceWith('index')
      return null
    }
    const [{ default: Page }] = await Promise.all([
      import('kiln/components/cycles/index'),
      this.cycles.load(),
    ])
    return { cycles: this.cycles, Page }
  }
}
