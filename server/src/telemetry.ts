// Benchdog Observe for kiln-server. `startServerTelemetry` runs before the app (src/main.ts):
// with KILN_OTLP_ENDPOINT, the server sends its spans, its logs and its errors (as issues) to the
// OTel Collector. With no endpoint it starts nothing, and the server works as before.
//
// - The request spans come from the Hono middleware of `@hono/otel` (`requestSpans`). The span
//   has the path and the route, never the query or a header.
// - The pg spans come from `instrumentPg` on the copy of `pg` of this bundle.
// - `observeStoreOf` gives the Observe data of the dashboard (KILN_OBSERVE_CLICKHOUSE_URL).
// https://github.com/honojs/middleware/tree/main/packages/otel
import { httpInstrumentationMiddleware } from '@hono/otel'
import { ClickHouseObserveStore } from '@benchdog-ts/observe'
import type { MiddlewareHandler } from 'hono'
import pg from 'pg'
import { readFlagEnv } from '@kiln/flags'
import {
  emitLog,
  instrumentPg,
  startTelemetry,
  telemetryOptions,
  type Telemetry,
  type TelemetryOptions,
} from '@kiln/telemetry'
import { readServerEnv, readStandaloneEnv, type ServerEnv } from './config.ts'

/** `service.name` of the spans and the logs of the server. */
export const SERVICE = 'kiln-server'

type Source = Record<string, string | undefined>

/**
 * Starts Benchdog Observe for the server, or gives null with no KILN_OTLP_ENDPOINT. The
 * environment of the records is KILN_FLAGS_ENVIRONMENT, so the dashboard finds them.
 */
export function startServerTelemetry(
  source: Source,
  test: Pick<TelemetryOptions, 'batch'> = {},
): Telemetry | null {
  const { KILN_OTLP_ENDPOINT } = readStandaloneEnv(source)
  const env = readServerEnv(source)
  const clickhouse = env.KILN_OBSERVE_CLICKHOUSE_URL
  const telemetry = startTelemetry({
    ...telemetryOptions(
      SERVICE,
      KILN_OTLP_ENDPOINT,
      readFlagEnv(source).KILN_FLAGS_ENVIRONMENT,
      source,
    ),
    // The queries of the Observe pages get no fetch span.
    quietOrigins: clickhouse ? [new URL(clickhouse).origin] : [],
    ...test,
  })
  if (telemetry) instrumentPg(pg)
  return telemetry
}

/**
 * A server span for each request. The URL of the span is the origin and the path: the query
 * can hold the code and the state of the sign-in.
 */
export function requestSpans(): MiddlewareHandler {
  return httpInstrumentationMiddleware({
    captureActiveRequests: false,
    getUrlFull: c => {
      const url = new URL(c.req.url)
      return `${url.origin}${url.pathname}`
    },
  })
}

/** Writes a log line to the console, and sends it to the Collector when telemetry is on. */
export function logLine(line: string): void {
  console.log(line)
  emitLog(line)
}

/** Writes an error line to the console, and sends it to the Collector when telemetry is on. */
export function logError(line: string): void {
  console.error(line)
  emitLog(line, 'error')
}

/**
 * The Observe data of the dashboard: ClickHouse at KILN_OBSERVE_CLICKHOUSE_URL, or undefined (the
 * Observe pages answer 404). The client takes the user and the password out of the URL, and
 * sends them in headers.
 */
export function observeStoreOf(
  env: ServerEnv,
  fetch: typeof globalThis.fetch,
): ClickHouseObserveStore | undefined {
  const url = env.KILN_OBSERVE_CLICKHOUSE_URL
  return url ? new ClickHouseObserveStore({ url, fetch }) : undefined
}
