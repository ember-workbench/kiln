import Service, { service } from '@ember/service'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import { OperateState, type default as OperateService } from 'kiln/services/operate'
import type StackListService from 'kiln/services/stack-list'
import type TrackerService from 'kiln/services/tracker'

/**
 * What the sidebar reads (board Sidebar): the list for its tree, the team for the Tracker group,
 * and Operate for its count. On a phone the sidebar is a drawer that is closed at first (FR-24),
 * and the page needs the same reads: the way back of a pull request names its stack. So the frame
 * asks for them there, and each read runs one time.
 */
export default class SidebarService extends Service {
  @service declare flags: FlagsService
  @service declare host: HostService
  @service declare operate: OperateService
  @service('stack-list') declare stackList: StackListService
  @service declare tracker: TrackerService

  async read(): Promise<void> {
    // GitHub can take seconds, and the issues and Operate come from the Kiln server: no read waits
    // for another one.
    await Promise.all([this.#readList(), this.#readServer()])
  }

  /** A link to a page other than the list: the tree needs the list too. */
  async #readList(): Promise<void> {
    if (this.host.ready && this.stackList.list === null && this.stackList.error === null)
      await this.stackList.load()
  }

  async #readServer(): Promise<void> {
    await this.flags.loading
    await this.#openTeam()
    if (this.host.ready && this.flags.on(Flag.Operate) && this.operate.state === OperateState.Idle)
      await this.operate.load()
  }

  /** Opens the team and reads Operate when their flags are on, as their pages do. */
  async #openTeam(): Promise<void> {
    const port = this.host.ready ? this.host.host?.tracker : undefined
    if (port && this.flags.on(Flag.Issues) && !this.tracker.source) await this.tracker.open(port)
  }
}

declare module '@ember/service' {
  interface Registry {
    sidebar: SidebarService
  }
}
