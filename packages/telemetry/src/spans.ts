// The spans, the errors and the log lines of a service, on the OpenTelemetry API only (the export
// `@kiln/telemetry/spans`). With no SDK started, each one does nothing. The Vercel functions of
// kiln-auth import this module, so they do not load the SDK.
import { context, propagation, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api'
import { logs, SeverityNumber } from '@opentelemetry/api-logs'

/** The headers of the trace context (W3C Trace Context and Baggage). */
const TRACE_HEADERS = ['traceparent', 'tracestate', 'baggage'] as const

/** Sends one log line to the Collector. With telemetry off, it does nothing. */
export function emitLog(line: string, severity: 'info' | 'error' = 'info'): void {
  logs.getLogger('kiln').emit({
    body: line,
    severityNumber: severity === 'error' ? SeverityNumber.ERROR : SeverityNumber.INFO,
    severityText: severity.toUpperCase(),
    context: context.active(),
  })
}

/** Records an error that the code caught on the active span, so it becomes an issue. */
export function recordError(error: unknown): void {
  const span = trace.getActiveSpan()
  if (!span) return
  span.recordException(error instanceof Error ? error : String(error))
  span.setStatus({ code: SpanStatusCode.ERROR })
}

/**
 * Runs `handle` in a server span: the method and the path, never the query or a header. The
 * span is a child of the `traceparent` of the request. With telemetry off, the span records
 * nothing.
 */
export function serverSpan(request: Request, handle: () => Promise<Response>): Promise<Response> {
  const url = new URL(request.url)
  const headers: Record<string, string> = {}
  for (const name of TRACE_HEADERS) {
    const value = request.headers.get(name)
    if (value !== null) headers[name] = value
  }
  const parent = propagation.extract(context.active(), headers)
  return trace.getTracer('@kiln/telemetry').startActiveSpan(
    `${request.method} ${url.pathname}`,
    {
      kind: SpanKind.SERVER,
      attributes: { 'http.request.method': request.method, 'url.path': url.pathname },
    },
    parent,
    async span => {
      try {
        const response = await handle()
        span.setAttribute('http.response.status_code', response.status)
        if (response.status >= 500) span.setStatus({ code: SpanStatusCode.ERROR })
        return response
      } catch (error) {
        recordError(error)
        throw error
      } finally {
        span.end()
      }
    },
  )
}
