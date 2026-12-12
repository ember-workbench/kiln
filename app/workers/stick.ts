// The Web Worker of the story stick (Kiln Tracker NFR-1): it runs the simulation of a plan, so
// the page stays responsive. The stick shows the medians first, and the range when this answers.
// The forecast panel (FR-24) gets its outlook here too.
// The file is outside app/, so the app does not load it as a module: Vite bundles it from the
// `new Worker(new URL(...))` of services/stick-range.ts.
import { outlookOf, simulateStick, type OutlookRequest, type StickRequest } from '@kiln/tracker'

type Job =
  | { id: number; kind: 'range'; request: StickRequest }
  | { id: number; kind: 'outlook'; request: OutlookRequest }

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<Job>) => void) | null
  postMessage(message: unknown): void
}

scope.onmessage = event => {
  const job = event.data
  const answer = job.kind === 'range' ? simulateStick(job.request) : outlookOf(job.request)
  scope.postMessage({ id: job.id, answer })
}
