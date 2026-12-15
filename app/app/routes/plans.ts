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
    // A list of the cache is not fresh: the page reads the list of GitHub first.
    if (!this.stackList.fresh) await this.stackList.load()
    return this.stackList
  }
}
