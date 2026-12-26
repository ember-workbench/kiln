import { describe, expect, it } from 'vitest'
import { waitFor } from '@switchyard-ts/core'
import { prNode } from '@kiln/host'
import { CannotRead, PrLoad, PrLoadState, fromPrNode, type PrFrame, type PrRequest } from '@kiln/pr'

const ref = (number: number) => ({ owner: 'joegaudet', repo: 'ember-lattice', number })
const request = (number: number, account = 'joegaudet'): PrRequest => ({
  ref: ref(number),
  account,
})
const frameOf = (number: number) => fromPrNode(prNode(number), 'joegaudet')

interface Read {
  request: PrRequest
  signal: AbortSignal
  answer(frame: PrFrame): void
  fail(error: unknown): void
}

/**
 * The reads of a test: each read waits until the test answers it or makes it fail. A read stops
 * when its signal aborts, as the GitHub client does. With `stops: false`, a read ignores its
 * signal, as a reply of the main process can come after the page stopped the call.
 */
function setup({ stops = true } = {}) {
  const reads: Read[] = []
  const offered: PrRequest[] = []
  const load = new PrLoad<string[]>({
    read: (request, signal) =>
      new Promise<PrFrame>((answer, fail) => {
        reads.push({ request, signal, answer, fail })
        if (stops) signal.addEventListener('abort', () => fail(signal.reason))
      }),
    offers: async request => {
      offered.push(request)
      return ['jg-review']
    },
  })
  load.start()
  return { load, reads, offered }
}

const settled = (load: PrLoad<string[]>) =>
  waitFor(load, machine => !machine.matches(PrLoadState.Loading))

// The load of the PR frame is a Switchyard machine (rebuild FR-9).
describe('PrLoad: the load of the PR frame (rebuild FR-9)', () => {
  it('starts with no pull request', () => {
    const { load } = setup()

    expect(load.matches(PrLoadState.Empty)).toBe(true)
    expect(load.frame).toBeNull()
  })

  it('reads the pull request of an open, then shows it', async () => {
    const { load, reads } = setup()

    load.open(request(226))

    expect(load.matches(PrLoadState.Loading)).toBe(true)
    expect(reads.map(read => read.request)).toEqual([request(226)])
    reads[0]!.answer(frameOf(226))
    await settled(load)
    expect(load.matches(PrLoadState.Shown)).toBe(true)
    expect(load.frame?.pr.number).toBe(226)
  })

  it('stops the read of #226 when the user opens #229, and shows #229', async () => {
    const { load, reads } = setup()

    load.open(request(226))
    load.open(request(229))

    expect(reads[0]!.signal.aborted).toBe(true)
    expect(reads[1]!.signal.aborted).toBe(false)
    reads[1]!.answer(frameOf(229))
    await settled(load)
    expect(load.frame?.pr.number).toBe(229)
  })

  it('does not show an answer that comes after its read stopped', async () => {
    const { load, reads } = setup({ stops: false })

    load.open(request(226))
    load.open(request(229))
    reads[0]!.answer(frameOf(226))
    await new Promise(done => setTimeout(done, 0))

    expect(load.matches(PrLoadState.Loading)).toBe(true)
    expect(load.frame).toBeNull()
    reads[1]!.answer(frameOf(229))
    await settled(load)
    expect(load.frame?.pr.number).toBe(229)
  })

  it('keeps the last pull request on the screen while it reads another one', async () => {
    const { load, reads } = setup()
    load.open(request(226))
    reads[0]!.answer(frameOf(226))
    await settled(load)

    load.open(request(229))

    expect(load.matches(PrLoadState.Loading)).toBe(true)
    expect(load.frame?.pr.number).toBe(226)
  })

  it('reads again on a refresh, and keeps the frame until the answer', async () => {
    const { load, reads } = setup()
    load.open(request(226))
    reads[0]!.answer(frameOf(226))
    await settled(load)

    load.refresh()

    expect(load.matches(PrLoadState.Loading)).toBe(true)
    expect(load.frame?.pr.number).toBe(226)
    expect(reads[1]!.request).toEqual(request(226))
    reads[1]!.answer(frameOf(226))
    await settled(load)
    expect(load.matches(PrLoadState.Shown)).toBe(true)
  })

  it('goes to CannotRead with the offers when GitHub answers NOT_FOUND', async () => {
    const { load, reads, offered } = setup()
    load.open(request(226))

    reads[0]!.fail(new CannotRead('Could not resolve to a PullRequest'))
    await waitFor(load, machine => machine.matches(PrLoadState.CannotRead))

    expect(load.frame).toBeNull()
    expect(load.offers).toEqual(['jg-review'])
    expect(offered).toEqual([request(226)])
    expect(load.error).toBeNull()
  })

  it('drops the offers of a read that stopped while Kiln looked for them', async () => {
    const reads: ((error: unknown) => void)[] = []
    let offer = (_: string[]) => {}
    const load = new PrLoad<string[]>({
      read: () => new Promise<PrFrame>((_, fail) => reads.push(fail)),
      offers: () => new Promise(resolve => (offer = resolve)),
    })
    load.start()
    load.open(request(226))
    reads[0]!(new CannotRead('Could not resolve to a PullRequest'))
    await new Promise(done => setTimeout(done, 0))

    load.open(request(229))
    reads[1]!(new Error('GitHub did not answer'))
    await settled(load)
    offer(['jg-review'])
    await new Promise(done => setTimeout(done, 0))

    expect(load.matches(PrLoadState.Failed)).toBe(true)
    expect(load.error).toBe('GitHub did not answer')
    expect(load.offers).toBeNull()
  })

  it('goes to Failed with the message of another error, and Retry reads again', async () => {
    const { load, reads } = setup()
    load.open(request(226))

    reads[0]!.fail(new Error('GitHub did not answer'))
    await settled(load)

    expect(load.matches(PrLoadState.Failed)).toBe(true)
    expect(load.error).toBe('GitHub did not answer')
    expect(load.frame).toBeNull()

    load.retry()
    expect(load.matches(PrLoadState.Loading)).toBe(true)
    reads[1]!.answer(frameOf(226))
    await settled(load)
    expect(load.matches(PrLoadState.Shown)).toBe(true)
    expect(load.error).toBeNull()
  })

  it('opens another pull request from CannotRead and from Failed', async () => {
    const { load, reads } = setup()
    load.open(request(226))
    reads[0]!.fail(new CannotRead('Not found'))
    await waitFor(load, machine => machine.matches(PrLoadState.CannotRead))

    load.open(request(226, 'jg-review'))
    reads[1]!.fail(new Error('Bad gateway'))
    await settled(load)
    load.open(request(229))

    expect(load.matches(PrLoadState.Loading)).toBe(true)
    expect(reads[2]!.request).toEqual(request(229))
  })

  it('clears the frame, and stops a read', async () => {
    const { load, reads } = setup()
    load.open(request(226))
    reads[0]!.answer(frameOf(226))
    await settled(load)
    load.open(request(229))

    load.clear()

    expect(reads[1]!.signal.aborted).toBe(true)
    expect(load.matches(PrLoadState.Empty)).toBe(true)
    expect(load.frame).toBeNull()
    expect(load.request).toBeNull()
  })

  it('stops the read when the machine stops, as when its owner goes', () => {
    const { load, reads } = setup()
    load.open(request(226))

    load.stop()

    expect(reads[0]!.signal.aborted).toBe(true)
  })
})
