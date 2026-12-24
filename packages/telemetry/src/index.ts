// Benchdog Observe for the Node services of Kiln: kiln-server and kiln-auth. `startTelemetry`
// starts `@benchdog-ts/otel` (the OTLP/HTTP export, the redaction, the flag checks, and the
// errors as issues) with the redaction rules of Kiln, then the fetch spans (undici). With no
// endpoint it starts nothing: no exporter, no instrumentation and no request.
//
// The services are esbuild bundles, so a require hook cannot patch a module in them. So the
// server gives its own copy of `pg` to `instrumentPg`, kiln-server makes its request spans with
// the Hono middleware of `@hono/otel`, and kiln-auth makes them with `serverSpan`. The fetch
// spans use the diagnostics channels of undici, which work in a bundle too.
// https://github.com/open-telemetry/opentelemetry-js-contrib/tree/main/packages/instrumentation-undici
import { flagChecked, corsAllowHeaders, startBenchdogOtel, TRACE_HEADERS } from '@benchdog-ts/otel'
import type { LogRecordExporter } from '@opentelemetry/sdk-logs'
import type { SpanExporter } from '@opentelemetry/sdk-trace-base'
import { registerInstrumentations } from '@opentelemetry/instrumentation'
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg'
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici'
// The product has one version: the version of app/package.json (CLAUDE.md).
import { version } from '../../../app/package.json'
import { KILN_RULES } from './rules.ts'

export { corsAllowHeaders, flagChecked, TRACE_HEADERS }
export { KILN_RULES }
export { emitLog, recordError, serverSpan } from './spans.ts'

/** The version of Kiln. */
export const KILN_VERSION: string = version

const SHA = /^[0-9a-f]{40}$/i

/** The commit of the build, from the host (Railway sets `RAILWAY_GIT_COMMIT_SHA`), or undefined. */
export function commitOf(env: Record<string, string | undefined>): string | undefined {
  const sha = env.RAILWAY_GIT_COMMIT_SHA?.trim()
  return sha && SHA.test(sha) ? sha.toLowerCase() : undefined
}

/** The release of the records: the git SHA of the build when the host gives it, else the version. */
export function releaseOf(env: Record<string, string | undefined>): string {
  return commitOf(env) ?? KILN_VERSION
}

/** The GitHub repo of the build, from the host (Railway), or undefined. */
function repositoryOf(env: Record<string, string | undefined>): string | undefined {
  const owner = env.RAILWAY_GIT_REPO_OWNER?.trim()
  const name = env.RAILWAY_GIT_REPO_NAME?.trim()
  return owner && name ? `https://github.com/${owner}/${name}` : undefined
}

export interface TelemetryOptions {
  /** `service.name`: `kiln-server` or `kiln-auth`. */
  service: string
  /** The OTLP/HTTP base URL of the Collector (`KILN_OTLP_ENDPOINT`). Empty: telemetry is off. */
  endpoint: string | undefined
  /** `deployment.environment.name`: the Benchdog environment. */
  environment: string
  /** `service.version`. */
  release: string
  /** `vcs.ref.head.revision`. */
  commit?: string | undefined
  /** `vcs.repository.url.full`. */
  repositoryUrl?: string | undefined
  /** The origins that get no fetch span, such as the ClickHouse of the dashboard. */
  quietOrigins?: string[]
  /** For tests: in place of the OTLP exporters, and no batches. */
  spanExporter?: SpanExporter
  logExporter?: LogRecordExporter
  batch?: boolean
}

/** The options of a service, from its environment and its settings. */
export function telemetryOptions(
  service: string,
  endpoint: string | undefined,
  environment: string,
  env: Record<string, string | undefined>,
): TelemetryOptions {
  return {
    service,
    endpoint,
    environment,
    release: releaseOf(env),
    commit: commitOf(env),
    repositoryUrl: repositoryOf(env),
  }
}

export interface Telemetry {
  /** Exports what is not exported yet. */
  flush(): Promise<void>
  /** Flushes, and stops each part. */
  shutdown(): Promise<void>
}

const pg = new Set<{ unpatch(): void }>()
let running = false

/**
 * Starts Benchdog Observe, or gives null with no endpoint. Call it before the app starts.
 */
export function startTelemetry(options: TelemetryOptions): Telemetry | null {
  const endpoint = options.endpoint?.trim()
  if (!endpoint) return null
  const quiet = new Set((options.quietOrigins ?? []).map(origin => new URL(origin).origin))
  const otel = startBenchdogOtel({
    service: options.service,
    environment: options.environment,
    release: options.release,
    endpoint,
    rules: KILN_RULES,
    ...(options.commit ? { commit: options.commit } : {}),
    ...(options.repositoryUrl ? { repositoryUrl: options.repositoryUrl } : {}),
    ...(options.spanExporter ? { spanExporter: options.spanExporter } : {}),
    ...(options.logExporter ? { logExporter: options.logExporter } : {}),
    ...(options.batch === undefined ? {} : { batch: options.batch }),
  })
  const stop = registerInstrumentations({
    instrumentations: [
      new UndiciInstrumentation({
        // No span for the Collector itself and for the quiet origins.
        ignoreRequestHook: request =>
          quiet.has(request.origin) || request.origin === new URL(endpoint).origin,
      }),
    ],
  })
  running = true
  return {
    flush: () => otel.flush(),
    async shutdown() {
      for (const patch of pg) patch.unpatch()
      pg.clear()
      stop()
      running = false
      await otel.shutdown()
    },
  }
}

/**
 * Gives a client span to each query of this copy of `pg` (the copy in the bundle of the
 * server). The span has the SQL with its `$1` marks, and never the value of a parameter. With
 * telemetry off, it does nothing.
 */
export function instrumentPg(module: object): void {
  if (!running) return
  const instrumentation = new PgInstrumentation({ enhancedDatabaseReporting: false })
  for (const definition of instrumentation.getModuleDefinitions())
    if (definition.name === 'pg') {
      definition.patch?.(module)
      pg.add({ unpatch: () => definition.unpatch?.(module) })
    }
}
