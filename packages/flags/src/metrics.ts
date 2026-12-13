// The metrics of Kiln for the guards of Benchdog (Kiln Tracker FR-18, WI-18): counters and
// timings for each flag variation. The app sends them to POST /metrics of the Kiln server, and
// the server sends them to POST /metrics of the admin API of Benchdog (ember-workbench/benchdog PR
// #136, spec/openapi.yaml). The app imports `@kiln/flags/metrics` only, for a small bundle.
import { defineValue, list, num, one, readValue, text } from '@kiln/github'

/**
 * One sample for one variation of a flag. A counter sends the units in `count` (sessions) and the
 * events in `sum` (errors). A timing sends the timings in `count` and their total in ms in `sum`.
 */
export interface MetricSample {
  flag: string
  variation: string
  metric: string
  count: number
  sum: number
}

/** The counter of the client errors: one unit for each window of the app, and its errors. */
export const CLIENT_ERRORS = 'client.errors'
/** The timing of a route change of the app, in ms. */
export const ROUTE_LOAD = 'route.load-ms'
/** The metrics that the app sends. The server refuses each other name. */
export const KILN_METRICS: readonly string[] = [CLIENT_ERRORS, ROUTE_LOAD]

/** The most samples in one request, as Benchdog takes them. */
export const MAX_SAMPLES = 500

/** The name of a metric, as Benchdog takes it. */
export const METRIC_NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/

const SampleValue = defineValue<MetricSample>('metric-sample', {
  flag: text(),
  variation: text(),
  metric: text(),
  count: num(),
  sum: num(),
})
const SamplesValue = defineValue<{ samples: MetricSample[] }>('metric-samples', {
  samples: list(one(SampleValue)),
})

const good = (s: MetricSample) =>
  METRIC_NAME.test(s.metric) && Number.isInteger(s.count) && s.count >= 0 && s.sum >= 0

/** The samples of a body `{ samples }`, or null when Benchdog would refuse them. */
export function readMetricSamples(raw: unknown): MetricSample[] | null {
  let read: { value: { samples: readonly MetricSample[] }; dropped: readonly unknown[] }
  try {
    read = readValue(SamplesValue, raw) as typeof read
  } catch {
    return null
  }
  const { samples } = read.value
  const ok = read.dropped.length === 0 && samples.length > 0 && samples.length <= MAX_SAMPLES
  if (!ok || !samples.every(good)) return null
  // A Millwork value is no plain object: copy the fields, so JSON.stringify sends them.
  return samples.map(({ flag, variation, metric, count, sum }) => ({
    flag,
    variation,
    metric,
    count,
    sum,
  }))
}
