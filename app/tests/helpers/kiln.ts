import type Owner from '@ember/owner'
import { settled } from '@ember/test-helpers'
import {
  FakeClock,
  FakeHost,
  fakeMainProcess,
  insightStatesAnswer,
  laddersAnswer,
  linksAnswer,
  pageAnswer,
  listAnswer,
  prAnswer,
  prNode,
  polishRest,
  polishTree,
  prRest,
  restackAnswer,
  stack12Nodes,
  type Channel,
} from '@kiln/host'
import type { ListNode } from '@kiln/github'
import type ClipboardService from 'kiln/services/clipboard'
import type ClockService from 'kiln/services/clock'
import type HostService from 'kiln/services/host'
import { memoryStorage, type default as PreferencesService } from 'kiln/services/preferences'

/** 14:02 UTC on the day of the plan. */
export const START = Date.UTC(2026, 11, 4, 14, 2)

/**
 * A desktop FakeHost with one gh account, and the recorded answers of the list: stack #12, with
 * #226 two commits behind its base, and the knowledge base of ember-lattice (FR-7).
 */
export function fakeHost(nodes: ListNode[] = stack12Nodes(), logins = ['joegaudet']): FakeHost {
  return withPrAnswers(
    new FakeHost({ accounts: logins.map(login => ({ login, source: 'gh' as const })) })
      .respond('KilnList', listAnswer(nodes))
      .respond('KilnRestack', restackAnswer({ 'virtual/port-tests': 2 }))
      .respond('KilnLinks', linksAnswer())
      .respond('KilnPage', pageAnswer())
      // ember-lattice has a knowledge base, so the list reads the ladders. These heads have none.
      .respond('KilnLadders', laddersAnswer())
      // #241, the recorded open pull request of the Coder insights of ember-lattice, merged (FR-23).
      .respond('KilnInsightStates', insightStatesAnswer({ 241: 'MERGED' })),
  )
}

/**
 * The ladders of Stack #12 (FR-14, FR-15): #226 with 2 rounds, rebased after them, and #229 with
 * one commit after its round. `rest` gives the answers of the compare calls.
 */
export function withPolish(
  host: FakeHost,
  rest: ReadonlyArray<readonly [string, { data: unknown } | Error]> = polishRest(),
): FakeHost {
  const tree = JSON.stringify(polishTree())
  // The heads of the list, and the heads of the PR answers that the PR frame reads (FR-16).
  const heads = [224, 226, 229, 231].flatMap(n => [`${n}`.padStart(40, '0'), prNode(n).headRefOid])
  host.respond('KilnLadders', laddersAnswer(Object.fromEntries(heads.map(h => [h, tree]))))
  for (const [operation, answer] of rest) host.respond(operation, answer)
  return host
}

/** The answers of the PR frame of Stack #12 (WI-3): the PR query, the files and the log. */
export function withPrAnswers(host: FakeHost): FakeHost {
  host.respond('KilnPr', prAnswer())
  for (const [operation, answer] of prRest()) host.respond(operation, answer)
  return host
}

/** Starts Kiln on this host and a fake clock, before `visit`. No real timer runs in a test. */
export async function startKiln(
  owner: Owner,
  host: FakeHost = fakeHost(),
  clock: FakeClock = new FakeClock(START),
): Promise<{ host: FakeHost; clock: FakeClock }> {
  ;(owner.lookup('service:clock') as ClockService).use(clock)
  ;(owner.lookup('service:preferences') as PreferencesService).use(memoryStorage())
  await (owner.lookup('service:host') as HostService).use(host)
  return { host, clock }
}

/** The operations and accounts of the GraphQL calls, for example `KilnList joegaudet`. */
export function callsOf(host: FakeHost): string[] {
  return host.calls.map(call => `${call.operation} ${call.account}`)
}

/**
 * Starts the desktop build on this host, as the main process of Electron would serve it: the
 * page has only the bridge of the preload script (`window.kiln`). Returns the channels that the
 * page used.
 */
export async function startDesktop(
  owner: Owner,
  host: FakeHost = fakeHost(),
  platform = 'darwin',
  clock: FakeClock = new FakeClock(START),
): Promise<{ host: FakeHost; channels: Channel[]; clock: FakeClock }> {
  ;(owner.lookup('service:clock') as ClockService).use(clock)
  ;(owner.lookup('service:preferences') as PreferencesService).use(memoryStorage())
  const main = fakeMainProcess(host)
  await (owner.lookup('service:host') as HostService).startDesktop({
    invoke: main.invoke,
    platform,
  })
  return { host, channels: main.channels, clock }
}

/** The texts that the page wrote to the clipboard. */
export function fakeClipboard(owner: Owner): string[] {
  const writes: string[] = []
  ;(owner.lookup('service:clipboard') as ClipboardService).use(async text => {
    writes.push(text)
  })
  return writes
}

const frame = () => new Promise(resolve => requestAnimationFrame(resolve))

/**
 * Lays the page out at this width in CSS px, as a window of that width. The test container
 * keeps its scale; only its width changes. The list reads the width with a ResizeObserver, and
 * reports it in the next frame with a test waiter, so `settled` waits for it.
 */
export async function atWidth(width: number): Promise<void> {
  document.getElementById('ember-testing')!.style.width = `${width}px`
  await frame()
  await frame()
  await settled()
}

/** The width of the test container as ember-qunit sets it. */
export function resetWidth(): void {
  document.getElementById('ember-testing')!.style.width = ''
}
