import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import type TrackerService from 'kiln/services/tracker'
import type IssueStick from 'kiln/components/issue-stick/index'

export interface IssueStickModel {
  /** The page. It loads with the route, so the start of Kiln does not load it. */
  Page: typeof IssueStick
}

/**
 * The story stick over the issues of a project or a cycle (Kiln Tracker WI-16, FR-16), behind
 * the flags tracker.issues and tracker.issue-stick. The host opens the team room, as the route
 * issues does. With a flag off, or a host with no tracker, the route shows the list.
 */
export default class IssueStickRoute extends Route<IssueStickModel | null> {
  @service declare flags: FlagsService
  @service declare host: HostService
  @service declare router: RouterService
  @service declare tracker: TrackerService

  override async model(): Promise<IssueStickModel | null> {
    await this.flags.loading
    const port = this.host.ready ? this.host.host?.tracker : undefined
    if (!port || !this.flags.on(Flag.Issues) || !this.flags.on(Flag.IssueStick)) {
      void this.router.replaceWith('index')
      return null
    }
    const [{ default: Page }] = await Promise.all([
      import('kiln/components/issue-stick/index'),
      this.tracker.open(port),
    ])
    return { Page }
  }
}
