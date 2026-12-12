import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import type TrackerService from 'kiln/services/tracker'
import type TeamSettingsPage from 'kiln/components/settings/index'

export interface TeamSettingsModel {
  /** The page. It loads with the route, so the start of Kiln does not load it. */
  Page: typeof TeamSettingsPage
}

/**
 * The issue types, custom fields, templates and rules of the team (Kiln Tracker WI-26), behind
 * the flags tracker.issues and tracker.parity. With a flag off, the route shows the issues.
 */
export default class TeamSettingsRoute extends Route<TeamSettingsModel | null> {
  @service declare flags: FlagsService
  @service declare host: HostService
  @service declare router: RouterService
  @service declare tracker: TrackerService

  override async model(): Promise<TeamSettingsModel | null> {
    await this.flags.loading
    const port = this.host.ready ? this.host.host?.tracker : undefined
    if (!port || !this.flags.on(Flag.Issues) || !this.flags.on(Flag.Parity)) {
      void this.router.replaceWith('issues')
      return null
    }
    const [{ default: Page }] = await Promise.all([
      import('kiln/components/settings/index'),
      this.tracker.open(port),
    ])
    return { Page }
  }
}
