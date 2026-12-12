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
})
