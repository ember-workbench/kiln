import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'

/**
 * The plans of the knowledge bases of the repos of the list (FR-19 of the ladders and insights
 * PRD). The list reads the links after the list, so the page reads the list first when it opens
 * here. With no account, the page shows the list.
 */
export default class PlansRoute extends Route<StackListService | null> {
  @service declare host: HostService
  @service declare router: RouterService
  @service('stack-list') declare stackList: StackListService

  override async model(): Promise<StackListService | null> {
    if (!this.host.ready) {
      void this.router.replaceWith('index')
      return null
    }
    // With no list, the page waits for it. A list of the cache shows at once, and its update runs.
    if (this.stackList.list === null) await this.stackList.load()
    else if (!this.stackList.fresh) void this.stackList.load()
    return this.stackList
  }
}
