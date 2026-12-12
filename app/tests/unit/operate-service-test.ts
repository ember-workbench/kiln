import { module, test } from 'qunit'
import { setupTest } from 'ember-qunit'
import { settled } from '@ember/test-helpers'
import { FakeHost, operateAnswer, type KilnServerAnswer } from '@kiln/host'
import type HostService from 'kiln/services/host'
import { OperateState, type default as OperateService } from 'kiln/services/operate'

// The load of Operate (Kiln Tracker FR-3, WI-6) is a Switchyard machine. A new load stops the
// load before it, so a slow answer of an old environment never replaces the answer of the new one.
module('Unit | the load of Operate (Tracker FR-3, WI-6)', function (hooks) {
  setupTest(hooks)

  test('the answer of the last environment wins, also when an older answer comes later', async function (assert) {
    const answers = new Map<string, (answer: KilnServerAnswer) => void>()
    const host = new FakeHost()
    host.kilnServer = {
      request: (_method, path) => new Promise(resolve => answers.set(path, resolve)),
    }
    ;(this.owner.lookup('service:host') as HostService).host = host
    const operate = this.owner.lookup('service:operate') as OperateService

    void operate.load('beta')
    void operate.load('production')
    answers.get('/operate?env=production')!({
      status: 200,
      body: operateAnswer({ environment: 'production' }),
    })
    answers.get('/operate?env=beta')!({ status: 200, body: operateAnswer({ environment: 'beta' }) })
    await settled()

    assert.strictEqual(operate.state, OperateState.Ready)
    assert.strictEqual(operate.answer?.environment, 'production')
  })

  test('a host with no Kiln server gives NoServer, and a 403 gives OwnersOnly', async function (assert) {
    const hostService = this.owner.lookup('service:host') as HostService
    const operate = this.owner.lookup('service:operate') as OperateService

    hostService.host = new FakeHost()
    await operate.load()
    assert.strictEqual(operate.state, OperateState.NoServer)

    hostService.host = new FakeHost().serve('GET', '/operate', 403, { error: 'Owners only' })
    await operate.load()
    assert.strictEqual(operate.state, OperateState.OwnersOnly)
    assert.strictEqual(operate.answer, null)
  })
})
