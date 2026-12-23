import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import type StackListService from 'kiln/services/stack-list'

/**
 * The plans of the story stick (Kiln Tracker FR-7): the plans of the knowledge bases of the
 * repos of the list. The list reads the links after the list, so the page reads the list first
 * when it opens here. With the flag off, or with no account, the page shows the list.
 */
export default class StickRoute extends Route<StackListService | null> {
  @service declare flags: FlagsService
  @service declare host: HostService
  @service declare router: RouterService
  @service('stack-list') declare stackList: StackListService

  override async model(): Promise<StackListService | null> {
    // The flags of the user from the Kiln server, when a link opens this page at the start.
    await this.flags.loading
    if (!this.flags.on(Flag.StoryStick) || !this.host.ready) {
      void this.router.replaceWith('index')
      return null
    }
    // The page shows skeleton items until the list and its links are read (board Loading A).
    if (this.stackList.list === null) void this.stackList.load()
    return this.stackList
  }
}
