import Service from '@ember/service'
import { tracked } from '@glimmer/tracking'
import {
  createClient,
  defineFlags,
  type BooleanKey,
  type BrowserClient,
  type ClientPayload,
} from '@benchdog-ts/client'
import { bool, defineValue, entries, one, orNullOrMissing, readValue, text } from '@kiln/github'
import type { Host } from '@kiln/host'
import { Flag } from 'kiln/enums'

/** The flags of Kiln, as Benchdog declares them. Each value of the `Flag` enum is here. */
export const KILN_FLAGS = defineFlags({
  tracker: { type: 'boolean' },
  'tracker.story-stick': { type: 'boolean' },
  'tracker.operate': { type: 'boolean' },
  'tracker.issues': { type: 'boolean' },
  'tracker.import': { type: 'boolean' },
  'tracker.issue-stick': { type: 'boolean' },
  'tracker.cycles': { type: 'boolean' },
  'tracker.views': { type: 'boolean' },
  'tracker.palette': { type: 'boolean' },
  'tracker.planning': { type: 'boolean' },
  'tracker.forecast': { type: 'boolean' },
  'tracker.linear': { type: 'boolean' },
  'tracker.parity': { type: 'boolean' },
})

/** The part of a Benchdog client payload (GET /flags of the Kiln server) that Kiln reads. */
interface FlagWire {
  value: boolean
  /** The variation of the user, for the metrics of the guards (FR-18). */
  variation?: string | null
}
const PayloadValue = defineValue<{ flags: Record<string, FlagWire> }>('flags-payload', {
  flags: entries(
    one(defineValue<FlagWire>('flag-value', { value: bool(), variation: orNullOrMissing(text()) })),
  ),
})

type KilnFlags = typeof KILN_FLAGS

const isKilnFlag = (key: string): key is BooleanKey<KilnFlags> => Object.hasOwn(KILN_FLAGS, key)

/** A Benchdog payload with these values, for one moment. */
function payloadOf(values: Readonly<Record<string, boolean>>): ClientPayload {
  return {
    generatedAt: '2026-12-06T00:00:00.000Z',
    flags: Object.fromEntries(
      Object.entries(values).map(([key, value]) => [key, { value, variation: null }]),
    ),
  }
}

/**
 * The Benchdog flags of Kiln (Kiln Tracker FR-2), on the Benchdog browser client. The Kiln
 * server gives the payload of Benchdog for the user (`loadFrom`, WI-6). With no server, each
 * flag is off, and the demo of the site turns the story stick on (`siteDemo()`). The service
 * moves to `@benchdog-ts/ember` when a release of it accepts Harnessed 0.11 (the PRD records it).
 */
export default class FlagsService extends Service {
  /** A new payload: each read of a flag renders again. */
  @tracked private revision = 0
  #client: BrowserClient<KilnFlags> = createClient({ flags: KILN_FLAGS, payload: payloadOf({}) })

  /** Uses these values of the flags. A flag that is not in the list is off. */
  /** True when the payload gives the flag `tracker` as off: then each tracker flag is off. */
  #trackerOff = false

  use(values: Readonly<Record<string, boolean>>): void {
    this.#trackerOff = values[Flag.Tracker.value] === false
    this.#client.close()
    this.#client = createClient({ flags: KILN_FLAGS, payload: payloadOf(values) })
    this.revision++
  }

  /**
   * Uses the flags of the user from GET /flags of the Kiln server. A build with no server, or an
   * answer that Kiln cannot read, keeps the flags as they are.
   */
  loadFrom(host: Host): Promise<void> {
    this.loading = this.#load(host)
    return this.loading
  }

  /** The variation of each flag of the user, from GET /flags. The metrics use it (FR-18). */
  variations: ReadonlyMap<string, string> = new Map()

  /** The read of GET /flags that runs now. A route behind a flag waits for it. */
  loading: Promise<void> = Promise.resolve()

  async #load(host: Host): Promise<void> {
    if (!host.kilnServer) return
    try {
      const answer = await host.kilnServer.request('GET', '/flags')
      if (answer.status !== 200) return
      const { flags } = readValue(PayloadValue, answer.body).value
      this.use(Object.fromEntries(Object.entries(flags).map(([key, flag]) => [key, flag.value])))
      this.variations = new Map(
        Object.entries(flags).flatMap(([key, flag]) =>
          flag.variation ? [[key, flag.variation] as const] : [],
        ),
      )
    } catch {
      // No network, or a payload of another shape: the flags stay as they are.
    }
  }

  /** True when the flag is on. */
  on(flag: Flag): boolean {
    void this.revision
    if (this.#trackerOff && flag.value.startsWith('tracker.')) return false
    return isKilnFlag(flag.value) && this.#client.enabled(flag.value)
  }
}

declare module '@ember/service' {
  interface Registry {
    flags: FlagsService
  }
}
