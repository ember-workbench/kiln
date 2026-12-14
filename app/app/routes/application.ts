import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type Transition from '@ember/routing/transition'
import type HostService from 'kiln/services/host'
import type MetricsService from 'kiln/services/metrics'
import type NavigationService from 'kiln/services/navigation'
import type PwaService from 'kiln/services/pwa'

/** The first URL is `/` with no query: the index route with no parameter. */
const isBare = (transition: Transition) =>
  transition.to?.name === 'index' && Object.keys(transition.to.queryParams).length === 0

/**
 * Starts the host of the build, and the PWA side of the page (FR-4). After a sign-in, the app
 * goes back to its route (FR-3).
 */
export default class ApplicationRoute extends Route {
  @service declare host: HostService
  @service declare pwa: PwaService
  @service declare router: RouterService
  @service declare navigation: NavigationService
  @service declare metrics: MetricsService

  override async beforeModel(transition: Transition): Promise<void> {
    // Back of the PR frame needs each view from the first one (FR-9).
    this.navigation.start()
    // The service worker registers while the page loads: the page does not wait for it.
    void this.pwa.start()
    await this.host.start()
    // The counters and timings of each flag variation, for the guards of Benchdog (FR-18).
    if (this.host.host) this.metrics.start(this.host.host)
    const route = this.host.takeReturn()
    if (route !== null) this.router.replaceWith(route)
    // The demo opens on its home when its URL has no route. A link to the list keeps the list.
    else if (this.host.demo?.home && isBare(transition))
      this.router.replaceWith(this.host.demo.home)
  }
}
