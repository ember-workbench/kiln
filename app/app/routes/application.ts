import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type HostService from 'kiln/services/host'
import type MetricsService from 'kiln/services/metrics'
import type ObserveService from 'kiln/services/observe'
import type PwaService from 'kiln/services/pwa'

/**
 * Starts the host of the build, and the PWA side of the page (FR-4). After a sign-in, the app
 * goes back to its route (FR-3).
 */
export default class ApplicationRoute extends Route {
  @service declare host: HostService
  @service declare pwa: PwaService
  @service declare router: RouterService
  @service declare metrics: MetricsService
  @service declare observe: ObserveService

  override async beforeModel(): Promise<void> {
    // In a host app, the page is not of Kiln: no RUM, no service worker and no metrics. An error of
    // the host app must not stop a rollout of Kiln.
    const own = this.host.app === null
    if (own) this.#startPage()
    await this.host.start()
    // The counters and timings of each flag variation, for the guards of Benchdog (FR-18).
    if (own && this.host.host) this.metrics.start(this.host.host)
    const route = this.host.takeReturn()
    if (route !== null) this.router.replaceWith(route)
  }

  #startPage(): void {
    // Benchdog Observe first: the RUM core wraps `fetch`, and the host keeps the `fetch` of its
    // start. With no Collector in the config, it starts nothing.
    this.observe.start()
    // The service worker registers while the page loads: the page does not wait for it.
    void this.pwa.start()
  }
}
