import Component from '@glimmer/component'
import type Owner from '@ember/owner'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { waitForPromise } from '@ember/test-waiters'
import { modifier } from 'ember-modifier'
import { Button, Card } from '@ember-joinery/ember'
import {
  FW7_STORE,
  IdbKeyStore,
  cacheMarker,
  readMarkers,
  readViewport,
  recordVisit,
  writeMarkers,
  type Marker,
  type Markers,
  type ProbeWindow,
  type Viewport,
} from '@kiln/web'
import { frameLayoutFor, watchWidth } from 'kiln/components/stack-list/layout'
import type ClipboardService from 'kiln/services/clipboard'
import type ClockService from 'kiln/services/clock'

interface ProbeEvent {
  /** The milliseconds since the page opened. */
  at: number
  type: string
  viewport: Viewport
}

interface Storage {
  persisted: boolean | null
  usage: number | null
  quota: number | null
}

interface Reading {
  name: string
  value: string
}

const NONE = 'Not in this browser'
const MAX_EVENTS = 50
const MB = 1_000_000

const utc = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`
const yesNo = (value: boolean) => (value ? 'Yes' : 'No')
const css = (size: string) => `${size} CSS px`
const megabytes = (bytes: number | null) =>
  bytes === null ? '?' : `${(bytes / MB).toLocaleString('en', { maximumFractionDigits: 1 })} MB`

function markerText(markers: Markers | null, marker: Marker | null): string {
  if (markers === null) return 'Kiln reads the marker'
  if (marker === null) return 'No marker'
  return `Written ${utc(marker.at)}, ${marker.days} ${marker.days === 1 ? 'day' : 'days'} ago`
}

const eventText = (event: ProbeEvent) =>
  `${(event.at / 1000).toFixed(1)} s: ${event.type}, ${css(`${event.viewport.width} x ${event.viewport.height}`)}, ratio ${event.viewport.dpr}`

/** The persistence and the size of the storage of the origin. */
async function storageOf(): Promise<Storage> {
  // https://developer.mozilla.org/docs/Web/API/StorageManager
  const storage = navigator.storage as StorageManager | undefined
  if (storage === undefined) return { persisted: null, usage: null, quota: null }
  const [persisted, estimate] = await Promise.all([storage.persisted(), storage.estimate()])
  return { persisted, usage: estimate.usage ?? null, quota: estimate.quota ?? null }
}

const layoutText = (width: number | null) =>
  width === null
    ? 'Kiln measures the shell'
    : `${frameLayoutFor(width).value}, at ${css(String(width))}`

const storageReadings = (storage: Storage | null): Reading[] => [
  {
    name: 'Persistent storage',
    value: storage === null || storage.persisted === null ? NONE : yesNo(storage.persisted),
  },
  {
    name: 'Storage used',
    value: storage === null ? NONE : `${megabytes(storage.usage)} of ${megabytes(storage.quota)}`,
  },
]

const probeWindow = () => window as unknown as ProbeWindow

/**
 * The probe of FW-7 (`#/fw7`). On the iPhone Duo, open it from the home screen. It shows the CSS
 * viewport and each resize and fold. It writes a marker to IndexedDB and to the cache, and each
 * later visit shows whether iOS kept them. The report goes into the plan. A probe, not a feature:
 * no page of Kiln links to it.
 */
export default class Fw7Probe extends Component {
  @service declare clock: ClockService
  @service declare clipboard: ClipboardService

  @tracked viewport: Viewport = readViewport(probeWindow())
  @tracked shellWidth: number | null = null
  @tracked events: ProbeEvent[] = []
  @tracked markers: Markers | null = null
  @tracked visits: string[] = []
  @tracked storage: Storage | null = null
  @tracked cacheNames: string[] = []
  @tracked copied = ''

  readonly #opened: number
  readonly #store = new IdbKeyStore(FW7_STORE)
  readonly #cache = cacheMarker(caches, new URL('fw7-marker', document.baseURI).href)

  constructor(owner: Owner, args: object) {
    super(owner, args)
    this.#opened = this.clock.clock.now()
    void waitForPromise(this.#load())
  }

  override willDestroy(): void {
    super.willDestroy()
    this.#store.close()
  }

  get readings(): Reading[] {
    const v = this.viewport
    const { storage } = this
    return [
      { name: 'CSS viewport', value: css(`${v.width} x ${v.height}`) },
      { name: 'Device pixel ratio', value: String(v.dpr) },
      { name: 'Screen', value: css(v.screen) },
      { name: 'Visual viewport', value: v.visual === null ? NONE : css(v.visual) },
      { name: 'Orientation', value: v.orientation ?? NONE },
      {
        name: 'Kiln layout',
        value: layoutText(this.shellWidth),
      },
      { name: 'Home screen app', value: yesNo(v.standalone) },
      { name: 'Posture', value: v.posture ?? NONE },
      { name: 'Viewport segments', value: v.segments ?? NONE },
      ...storageReadings(storage),
      { name: 'Service worker', value: yesNo(navigator.serviceWorker?.controller != null) },
      { name: 'Caches', value: this.cacheNames.length === 0 ? 'None' : this.cacheNames.join(', ') },
    ]
  }

  get markerRows(): Reading[] {
    return [
      { name: 'IndexedDB', value: markerText(this.markers, this.markers?.idb ?? null) },
      { name: 'Cache', value: markerText(this.markers, this.markers?.cache ?? null) },
    ]
  }

  get eventTexts(): string[] {
    return this.events.map(eventText)
  }

  get visitTexts(): string[] {
    return this.visits.map(utc)
  }

  async #load(): Promise<void> {
    const now = this.clock.clock.now()
    const visits = await recordVisit(this.#store, now)
    const markers = await readMarkers(this.#store, this.#cache, now)
    const storage = await storageOf()
    const cacheNames = await caches.keys()
    if (this.isDestroying) return
    this.visits = visits.toReversed()
    this.markers = markers
    this.storage = storage
    this.cacheNames = cacheNames
  }

  setShellWidth = (width: number): void => {
    this.shellWidth = width
  }

  /** Each resize, turn and fold adds an event, with the viewport after it. */
  watch = modifier(() => {
    const record = (type: string) => () => {
      this.viewport = readViewport(probeWindow())
      const event = { at: this.clock.clock.now() - this.#opened, type, viewport: this.viewport }
      this.events = [event, ...this.events].slice(0, MAX_EVENTS)
    }
    const posture = (navigator as { devicePosture?: EventTarget }).devicePosture
    const targets: [EventTarget | null | undefined, string, string][] = [
      [window, 'resize', 'resize'],
      [window, 'orientationchange', 'orientationchange'],
      [screen.orientation, 'change', 'orientation change'],
      [window.visualViewport, 'resize', 'visual viewport resize'],
      [posture, 'change', 'posture change'],
    ]
    const added = targets.flatMap(([target, name, type]) => {
      if (target === null || target === undefined) return []
      const listener = record(type)
      target.addEventListener(name, listener)
      return [() => target.removeEventListener(name, listener)]
    })
    return () => added.forEach(remove => remove())
  })

  writeMarkers = (): Promise<void> =>
    waitForPromise(
      (async () => {
        const now = this.clock.clock.now()
        await writeMarkers(this.#store, this.#cache, now)
        this.markers = await readMarkers(this.#store, this.#cache, now)
      })(),
    )

  copyReport = (): Promise<void> =>
    waitForPromise(
      (async () => {
        const report = {
          ran: new Date(this.clock.clock.now()).toISOString(),
          userAgent: navigator.userAgent,
          viewport: this.viewport,
          layout:
            this.shellWidth === null
              ? null
              : { width: this.shellWidth, layout: frameLayoutFor(this.shellWidth).value },
          events: this.events,
          markers: this.markers,
          visits: this.visits,
          storage: this.storage,
          serviceWorker: navigator.serviceWorker?.controller != null,
          caches: this.cacheNames,
        }
        await this.clipboard.write(JSON.stringify(report, null, 2))
        this.copied = 'Copied the report.'
      })(),
    )

  <template>
    <section
      class='kiln-fw7'
      aria-labelledby='kiln-fw7-title'
      data-test-kiln-fw7
      {{this.watch}}
      {{watchWidth this.setShellWidth}}
    >
      <h1 id='kiln-fw7-title' class='kiln-title'>FW-7: the screens and the storage</h1>
      <p class='kiln-muted'>Open this page from the home screen. Fold and unfold the phone. Write
        the markers. Open the page again after a restart and after 7 days, and copy the report each
        time.</p>

      <Card as |c|>
        <c.Header><c.Title><h2>The viewport</h2></c.Title></c.Header>
        <c.Content>
          <dl class='kiln-fw7-list'>
            {{#each this.readings as |reading|}}
              <dt>{{reading.name}}</dt>
              <dd data-test-kiln-fw7-reading={{reading.name}}>{{reading.value}}</dd>
            {{/each}}
          </dl>
        </c.Content>
      </Card>

      <Card as |c|>
        <c.Header><c.Title><h2>Resizes and folds</h2></c.Title></c.Header>
        <c.Content>
          {{#if this.eventTexts.length}}
            <ol class='kiln-fw7-events' aria-label='Events, the newest first'>
              {{#each this.eventTexts as |text|}}
                <li data-test-kiln-fw7-event>{{text}}</li>
              {{/each}}
            </ol>
          {{else}}
            <p class='kiln-muted'>No event yet. Fold or turn the phone.</p>
          {{/if}}
        </c.Content>
      </Card>

      <Card as |c|>
        <c.Header><c.Title><h2>The markers</h2></c.Title></c.Header>
        <c.Content>
          <dl class='kiln-fw7-list'>
            {{#each this.markerRows as |row|}}
              <dt>{{row.name}}</dt>
              <dd data-test-kiln-fw7-marker={{row.name}}>{{row.value}}</dd>
            {{/each}}
          </dl>
          <h3 class='kiln-fw7-visits-title'>Visits, the newest first</h3>
          <ol class='kiln-fw7-events'>
            {{#each this.visitTexts as |text|}}
              <li data-test-kiln-fw7-visit>{{text}}</li>
            {{/each}}
          </ol>
        </c.Content>
        <c.Footer class='kiln-fw7-actions'>
          <Button {{on 'click' this.writeMarkers}}>Write the markers</Button>
          <Button @variant='outline' {{on 'click' this.copyReport}}>Copy the report</Button>
          <span role='status' data-test-kiln-fw7-copied>{{this.copied}}</span>
        </c.Footer>
      </Card>
    </section>
  </template>
}
