// The load of the feature cycles (Kiln Tracker WI-32): a Switchyard machine over GET /cycles.
import { describe, expect, it } from 'vitest'
import { waitFor } from '@switchyard-ts/core'
import { FakeHost, cyclesAnswer } from '@kiln/host'
import { CyclesLoad, CyclesState, settledOf } from '@kiln/flags/cycles-load'

const settled = (load: CyclesLoad) => waitFor(load, settledOf)

describe('the load of the feature cycles', () => {
  it('reads the answer of the server', async () => {
    const host = new FakeHost().serve('GET', '/cycles', 200, cyclesAnswer())
    const load = new CyclesLoad(() => host.kilnServer).start()
    load.open()
    await settled(load)
    expect(load.state).toBe(CyclesState.Ready)
    expect(load.answer?.team).toBe('HAR')
    expect(load.answer?.current?.flag).toBe('driver.playwright')
  })

  it('gives NoServer with no Kiln server, and NoTeam after a 403', async () => {
    const none = new CyclesLoad(() => undefined).start()
    none.open()
    await settled(none)
    expect(none.state).toBe(CyclesState.NoServer)

    const host = new FakeHost().serve('GET', '/cycles', 403, { error: 'You are not in this team' })
    const refused = new CyclesLoad(() => host.kilnServer).start()
    refused.open()
    await settled(refused)
    expect(refused.state).toBe(CyclesState.NoTeam)
    expect(refused.answer).toBeNull()
  })

  it('gives Failed with the reason when the answer is bad', async () => {
    const host = new FakeHost().serve('GET', '/cycles', 200, { team: 7 })
    const load = new CyclesLoad(() => host.kilnServer).start()
    load.open()
    await settled(load)
    expect(load.state).toBe(CyclesState.Failed)
    expect(load.error).toMatch(/Kiln cannot read the feature cycles/)
  })

  it('gives Failed with the status of another answer, or with the words for no error', async () => {
    const host = new FakeHost().serve('GET', '/cycles', 500, {})
    const load = new CyclesLoad(() => host.kilnServer).start()
    load.open()
    await settled(load)
    expect(load.state).toBe(CyclesState.Failed)
    expect(load.error).toBe('The server answered 500')

    const silent = new CyclesLoad(() => ({ request: () => Promise.reject('no') }) as never).start()
    silent.open()
    await settled(silent)
    expect(silent.error).toBe('The Kiln server did not answer')
    expect(silent.refused).toBeNull()
  })

  it('drops the answer and the error of a read that a new read stopped', async () => {
    type Answer = { status: number; body: unknown }
    const replies: { resolve(answer: Answer): void; reject(error: Error): void }[] = []
    const load = new CyclesLoad(
      () =>
        ({
          request: () =>
            new Promise((resolve, reject) => {
              replies.push({ resolve, reject })
            }),
        }) as never,
    ).start()
    load.open()
    load.open()
    load.open()
    replies[0]!.resolve({ status: 200, body: { ...cyclesAnswer(), team: 'OLD' } })
    replies[1]!.reject(new Error('old'))
    await new Promise(done => setTimeout(done, 0))

    expect(load.state).toBe(CyclesState.Loading)
    expect([load.answer, load.error]).toEqual([null, null])
    replies[2]!.resolve({ status: 200, body: cyclesAnswer() })
    await settled(load)
    expect(load.answer?.team).toBe('HAR')
  })
})
