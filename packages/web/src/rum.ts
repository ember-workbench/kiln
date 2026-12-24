// Benchdog Observe in the PWA: the RUM core of `@benchdog-ts/rum` (page views, web vitals,
// errors, and the fetch and interaction spans). The config of the build gives the endpoint of
// the OTel Collector (`KILN_OTLP_ENDPOINT`). A build with no endpoint sends nothing.
//
// Consent: Kiln shows no consent banner. OBSERVE.md section 3.3 has two modes: opt-in (GDPR, the
// default) and opt-out (CCPA). No mode lets a page send full RUM with no choice of the user in
// each place, so the PWA uses opt-in with no choice: the cookieless mode of section 3.2. It keeps
// no ID (no cookie, no localStorage, no sessionStorage), and it sends only page views, web vitals
// and errors, with no ID. Spans and events do not go out. No session replay.
// https://github.com/ember-workbench/benchdog/blob/main/spec/OBSERVE.md
//
// The `traceparent` goes to the page origin and to the Kiln server only (`propagate`), so the
// spans of the server keep the trace ID of the click. GitHub and the auth worker get no trace
// header: their CORS does not allow it.
import { createConsent } from '@benchdog-ts/client'
import { createRum, type Rum, type RumOptions } from '@benchdog-ts/rum'
import { KILN_RULES } from '@kiln/telemetry/rules'

export type { Rum }

/** `service.name` of the records of the PWA. */
export const RUM_SERVICE = 'kiln-app'

/** `deployment.environment.name`: the Benchdog environment of Kiln. */
export const RUM_ENVIRONMENT = 'production'

/** The version of the consent settings. A new version asks again, when Kiln has a banner. */
const CONSENT_VERSION = '1'

export interface RumConfig {
  /** The OTLP/HTTP URL of the Collector, such as `https://otel.ember-workbench.dev`. */
  endpoint: string | null | undefined
  /** `service.version`: the version of Kiln. */
  release: string
  /** The Kiln server (`KILN_TRACKER_SERVER`): its origin gets `traceparent`. */
  trackerServer: string | null | undefined
}

/** The options of the RUM core, or null with no endpoint. */
export function rumOptions(config: RumConfig): RumOptions | null {
  const endpoint = config.endpoint?.trim()
  if (!endpoint) return null
  return {
    endpoint,
    service: RUM_SERVICE,
    environment: RUM_ENVIRONMENT,
    release: config.release,
    // The cookieless mode: opt-in with no choice, and no storage for an ID.
    consent: createConsent({
      mode: 'opt-in',
      version: CONSENT_VERSION,
      storage: null,
      session: null,
      gtag: null,
    }),
    propagate: config.trackerServer ? [new URL(config.trackerServer).origin] : [],
    rules: KILN_RULES,
  }
}

/**
 * Starts the RUM core, or gives null with no endpoint. Start it before the host of the PWA: the
 * core wraps `fetch`, and WebHost keeps the `fetch` of its start.
 */
export function startRum(
  config: RumConfig,
  create: (options: RumOptions) => Rum = createRum,
): Rum | null {
  const options = rumOptions(config)
  return options ? create(options) : null
}
