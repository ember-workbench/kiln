// Benchdog Observe for kiln-auth. `startWorkerTelemetry` runs before the Node server
// (src/main.ts): with KILN_OTLP_ENDPOINT, the worker sends a span for each request
// (`serverSpan` in node.ts), its log lines, and each error of 500 or more as an issue. With no
// endpoint it starts nothing. The Vercel functions send no telemetry.
import {
  startTelemetry,
  telemetryOptions,
  type Telemetry,
  type TelemetryOptions,
} from '@kiln/telemetry'

/** `service.name` of the spans and the logs of the worker. */
export const SERVICE = 'kiln-auth'

/** `deployment.environment.name`: the Benchdog environment of Kiln. */
export const ENVIRONMENT = 'production'

/** Starts Benchdog Observe for the worker, or gives null with no KILN_OTLP_ENDPOINT. */
export function startWorkerTelemetry(
  env: Record<string, string | undefined>,
  test: Pick<TelemetryOptions, 'batch'> = {},
): Telemetry | null {
  return startTelemetry({
    ...telemetryOptions(SERVICE, env.KILN_OTLP_ENDPOINT, ENVIRONMENT, env),
    ...test,
  })
}
