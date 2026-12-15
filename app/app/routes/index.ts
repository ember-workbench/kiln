import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'

/**
 * The Created list of the account (FR-5), its Review requests with `?list=review-requests`
 * (FR-20), or its Inbox with `?list=inbox` (DEC-4 of the three-pane plan). With no account, the page asks for a sign-in.
 */
export default class IndexRoute extends Route {
  @service declare host: HostService
  @service('stack-list') declare stackList: StackListService

  queryParams = { list: { refreshModel: true } }

  /**
   * Starts the read of the list and returns at once: the three panes show skeleton bars until
   * GitHub answers (board Loading A).
   */
  model(params: { list?: string }): StackListService | null {
    const kind =
      params.list === 'review-requests' || params.list === 'inbox' ? params.list : 'created'
    this.stackList.useKind(kind)
    if (!this.host.ready) {
      // After a sign-out: the list of the old account goes, and its refresh stops.
      this.stackList.clear()
      return null
    }
    if (this.stackList.list === null) void this.stackList.load()
    this.stackList.start()
    return this.stackList
  }

  override deactivate(): void {
    this.stackList.stop()
  }
}
