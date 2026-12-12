import Service, { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { waitForPromise } from '@ember/test-waiters'
import type { Host } from '@kiln/host'
import { CLIENT_ERRORS, ROUTE_LOAD, type MetricSample } from '@kiln/flags/metrics'
import type ClockService from 'kiln/services/clock'
import type FlagsService from 'kiln/services/flags'
import type HostService from 'kiln/services/host'

/** One window of the metrics: Kiln sends it each minute. */
export const WINDOW_MS = 60_000

/**
 * The metrics of Kiln for the guards of Benchdog (Kiln Tracker FR-18, WI-18). Each minute, Kiln
 * sends the client errors and the route timings for each flag variation of the user to
 * POST /metrics of the Kiln server. A guard compares the variation of a rollout with its control.
 */
export default class MetricsService extends Service {
  @service declare clock: ClockService
  @service declare flags: FlagsService
  @service('host') declare hostService: HostService
  @service declare router: RouterService

  #errors = 0
  #timings = { count: 0, sum: 0 }
  #stop: (() => void) | null = null

  /** Counts one client error. */
  error = (): void => {
    this.#errors++
  }

  /** Adds one timing in ms. */
  timing(_metric: typeof ROUTE_LOAD, ms: number): void {
    this.#timings.count++
    this.#timings.sum += Math.max(0, ms)
  }

  /** Starts the window timer, and listens to the errors and the route changes of the page. */
  start(host: Host): void {
    this.stop()
    // Only a build with a Kiln server can send the samples.
    if (!host.kilnServer) return
    const clock = this.clock.clock
    const timer = clock.setInterval(() => void waitForPromise(this.#flush(host)), WINDOW_MS)
    const onReject = () => this.error()
    let started: number | null = null
    const onWill = () => void (started ??= clock.now())
    const onDid = () => {
      if (started !== null) this.timing(ROUTE_LOAD, clock.now() - started)
      started = null
    }
    window.addEventListener('error', this.error)
    window.addEventListener('unhandledrejection', onReject)
    this.router.on('routeWillChange', onWill)
    this.router.on('routeDidChange', onDid)
    this.#stop = () => {
      clock.clearInterval(timer)
      window.removeEventListener('error', this.error)
      window.removeEventListener('unhandledrejection', onReject)
      this.router.off('routeWillChange', onWill)
      this.router.off('routeDidChange', onDid)
    }
  }

  /** Stops the timer and the listeners, for example at the sign-out. */
  stop(): void {
    this.#stop?.()
    this.#stop = null
  }

  override willDestroy(): void {
    this.stop()
    super.willDestroy()
  }

  /** The samples of this window, for each flag variation of the user. */
  #samples(): MetricSample[] {
    const errors = this.#errors
    const timings = this.#timings
    this.#errors = 0
    this.#timings = { count: 0, sum: 0 }
    return [...this.flags.variations].flatMap(([flag, variation]) => [
      { flag, variation, metric: CLIENT_ERRORS, count: 1, sum: errors },
      ...(timings.count > 0 ? [{ flag, variation, metric: ROUTE_LOAD, ...timings }] : []),
    ])
  }

  async #flush(host: Host): Promise<void> {
    // Each end of the sign-in (sign-out, a refused refresh) takes the host away: stop here once.
    if (this.hostService.host !== host) return this.stop()
    const samples = this.#samples()
    if (!host.kilnServer || samples.length === 0) return
    try {
      await host.kilnServer.request('POST', '/metrics', { samples })
    } catch {
      // No network: the samples of this window are lost. A guard needs a trend, not each sample.
    }
  }
}

declare module '@ember/service' {
  interface Registry {
    metrics: MetricsService
  }
}
