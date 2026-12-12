import Service from '@ember/service'
import { tracked } from '@glimmer/tracking'
import { waitForPromise } from '@ember/test-waiters'
import type { Outlook, OutlookRequest, SpanRange, StickRequest } from '@kiln/tracker'

/** A job of the worker: the range of a stick, or the outlook of the forecast panel (FR-24). */
type Job = { kind: 'range'; request: StickRequest } | { kind: 'outlook'; request: OutlookRequest }

// The engine loads only for a job on the page, so it is not in the scripts of the page (rebuild
// NFR-1). This needs "sideEffects": false in @kiln/tracker. The worker has its own copy.
const runOnPage = async (job: Job): Promise<SpanRange | Outlook> => {
  const { outlookOf, simulateStick } = await import('../../workers/engine.ts')
  return job.kind === 'range' ? simulateStick(job.request) : outlookOf(job.request)
}

/** The answer of one job: null while the simulation runs. */
class Entry {
  @tracked answer: SpanRange | Outlook | null = null
}

/** The ranges that the service keeps: the stick goes back to an earlier mode at once. */
const KEEP = 24

const frame = () => new Promise(resolve => requestAnimationFrame(resolve))

/**
 * The range of the span of a plan (Kiln Tracker FR-6), from a Web Worker (NFR-1). The stick
 * shows the medians first, and the range when the worker answers. The same request gives the
 * same range, so the service keeps the answers. With no worker (a browser that refuses it), the
 * simulation runs on the page, after the first draw.
 */
export default class StickRangeService extends Service {
  #entries = new Map<string, Entry>()
  #worker: Worker | null | undefined
  #next = 1
  #waiting = new Map<number, { job: Job; resolve: (answer: SpanRange | Outlook) => void }>()

  /** The range of the request, or null while it runs. A test waits for each run. */
  of(request: StickRequest): SpanRange | null {
    return this.#answer({ kind: 'range', request }) as SpanRange | null
  }

  /** The forecast panel of a stick (FR-24), or null while it runs. */
  outlook(request: OutlookRequest): Outlook | null {
    return this.#answer({ kind: 'outlook', request }) as Outlook | null
  }

  #answer(job: Job): SpanRange | Outlook | null {
    const key = JSON.stringify(job)
    let entry = this.#entries.get(key)
    if (entry === undefined) {
      const made = new Entry()
      entry = made
      this.#entries.set(key, made)
      if (this.#entries.size > KEEP) this.#entries.delete(this.#entries.keys().next().value!)
      void waitForPromise(this.#run(job)).then(answer => (made.answer = answer))
    }
    return entry.answer
  }

  override willDestroy(): void {
    this.#worker?.terminate()
    super.willDestroy()
  }

  #run(job: Job): Promise<SpanRange | Outlook> {
    const worker = this.#start()
    if (worker === null) return frame().then(() => runOnPage(job))
    const id = this.#next++
    return new Promise(resolve => {
      this.#waiting.set(id, { job, resolve })
      worker.postMessage({ id, ...job })
    })
  }

  /** The worker, made at the first request. Null when the browser refuses it. */
  #start(): Worker | null {
    if (this.#worker !== undefined) return this.#worker
    try {
      const worker = new Worker(new URL('../../workers/stick.ts', import.meta.url), {
        type: 'module',
      })
      worker.onmessage = (event: MessageEvent<{ id: number; answer: SpanRange | Outlook }>) => {
        this.#waiting.get(event.data.id)?.resolve(event.data.answer)
        this.#waiting.delete(event.data.id)
      }
      // A worker that does not load: each waiting run and each next run goes on the page.
      worker.onerror = () => {
        worker.terminate()
        this.#worker = null
        for (const { job, resolve } of this.#waiting.values()) void runOnPage(job).then(resolve)
        this.#waiting.clear()
      }
      this.#worker = worker
    } catch {
      this.#worker = null
    }
    return this.#worker
  }
}

declare module '@ember/service' {
  interface Registry {
    'stick-range': StickRangeService
  }
}
