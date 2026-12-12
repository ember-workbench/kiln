// The load of Operate (Kiln Tracker FR-3, WI-6): a Switchyard machine. A new load stops the old
// one, a 403 gives OwnersOnly, and a refused control keeps the answer with its error.
import { describe, expect, it } from 'vitest'
import { waitFor } from '@switchyard-ts/core'
import { FakeHost, operateAnswer, type KilnServerAnswer } from '@kiln/host'
import { FlagControl } from '@kiln/flags/operate'
import { OperateLoad, OperateState, settledOf } from '@kiln/flags/operate-load'

const settled = (load: OperateLoad) => waitFor(load, settledOf)

describe('the load of Operate', () => {
  it('keeps the answer of the last environment, also when an older answer comes later', async () => {
    const answers = new Map<string, (answer: KilnServerAnswer) => void>()
    const load = new OperateLoad(() => ({
      request: (_method, path) => new Promise(resolve => answers.set(path, resolve)),
    })).start()

    load.open('beta')
    load.open('production')
    answers.get('/operate?env=production')!({
      status: 200,
      body: operateAnswer({ environment: 'production' }),
    })
    await settled(load)
    answers.get('/operate?env=beta')!({ status: 200, body: operateAnswer({ environment: 'beta' }) })
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(load.state).toBe(OperateState.Ready)
    expect(load.answer?.environment).toBe('production')
  })

  it('gives NoServer with no Kiln server, and OwnersOnly with no answer after a 403', async () => {
    const none = new OperateLoad(() => undefined).start()
    none.open()
    await settled(none)
    expect(none.state).toBe(OperateState.NoServer)

    const host = new FakeHost().serve('GET', '/operate', 403, { error: 'Owners only' })
    const refused = new OperateLoad(() => host.kilnServer).start()
    refused.open()
    await settled(refused)
    expect(refused.state).toBe(OperateState.OwnersOnly)
    expect(refused.answer).toBeNull()
  })

  it('runs a control, and keeps the answer with the error when the server refuses it', async () => {
    const host = new FakeHost()
      .serve('GET', '/operate', 200, operateAnswer())
      .serve('POST', '/operate/flags/driver.playwright/halt?env=production', 502, {
        error: 'Benchdog did not answer',
      })
      .serve('POST', '/operate/flags/driver.playwright/step?env=production', 409, { error: 7 })
    const load = new OperateLoad(() => host.kilnServer).start()
    load.open()
    await settled(load)

    load.run('driver.playwright', FlagControl.Halt)
    await settled(load)
    expect(load.state).toBe(OperateState.Ready)
    expect(load.error).toBe('Benchdog did not answer')
    expect(load.answer?.environment).toBe('production')

    load.run('driver.playwright', FlagControl.Step)
    await settled(load)
    expect(load.error).toBe('The server answered 409')
  })
})
