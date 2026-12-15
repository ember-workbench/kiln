import Service, { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type Transition from '@ember/routing/transition'
import { startRum, type Rum, type RumConfig } from '@kiln/web'
import config from 'kiln/config/environment'

/** The parts of the config of the app that Benchdog Observe reads. */
interface ObserveAppConfig {
  environment?: unknown
  APP: Record<string, unknown>
}

const textOrNull = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null)

/**
 * The config of the RUM core. Only the browser PWA sends: the tests, the demo of the site and the
 * desktop app get no endpoint. The page of the desktop app connects to nothing (NFR-1), and its
 * build sets no endpoint.
 */
export function rumConfigOf(
  app: ObserveAppConfig,
  page: { kiln?: unknown; kilnDemo?: unknown },
): RumConfig {
  const off = app.environment === 'test' || page.kiln !== undefined || page.kilnDemo !== undefined
  return {
    endpoint: off ? null : textOrNull(app.APP['otlpEndpoint']),
    release: textOrNull(app.APP['release']) ?? '0.0.0',
    trackerServer: textOrNull(app.APP['trackerServer']),
  }
}

/**
 * Benchdog Observe in the PWA (`startRum` of @kiln/web): page views, web vitals and errors in the
 * cookieless mode, and a route span for each transition. The application route starts it before
 * the host, because the RUM core wraps `fetch`.
 */
export default class ObserveService extends Service {
  @service declare router: RouterService

  rum: Rum | null = null
  #stop: (() => void) | null = null

  start(): void {
    if (this.rum !== null) return
    const rum = startRum(rumConfigOf(config, window))
    if (rum === null) return
    this.rum = rum
    // The route names, never the URL: a URL can hold an ID.
    let end: (() => void) | undefined
    const onWill = (transition: Transition) => {
      end?.()
      end = rum.route(transition.to?.name ?? '', transition.from?.name)
    }
    const onDid = () => {
      end?.()
      end = undefined
    }
    this.router.on('routeWillChange', onWill)
    this.router.on('routeDidChange', onDid)
    this.#stop = () => {
      this.router.off('routeWillChange', onWill)
      this.router.off('routeDidChange', onDid)
      rum.stop()
    }
  }

  override willDestroy(): void {
    this.#stop?.()
    this.#stop = null
    this.rum = null
    super.willDestroy()
  }
}

declare module '@ember/service' {
  interface Registry {
    observe: ObserveService
  }
}
