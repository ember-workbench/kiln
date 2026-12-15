import { module, test } from 'qunit'
import { setupTest } from 'ember-qunit'
import { rumConfigOf } from 'kiln/services/observe'
import type ObserveService from 'kiln/services/observe'

// Benchdog Observe in the PWA. Only the browser PWA with a Collector in its config starts the RUM
// core: the tests, the demo of the site and the desktop app (its page connects to nothing) do not.
module('Unit | Benchdog Observe in the PWA', function (hooks) {
  setupTest(hooks)

  const APP = {
    otlpEndpoint: 'https://otel.ember-workbench.dev',
    release: '0.4.0',
    trackerServer: 'https://kiln-api.ember-workbench.dev',
  }

  test('the PWA sends to the Collector of its config, with the release and the Kiln server', function (assert) {
    assert.deepEqual(rumConfigOf({ environment: 'production', APP }, {}), {
      endpoint: 'https://otel.ember-workbench.dev',
      release: '0.4.0',
      trackerServer: 'https://kiln-api.ember-workbench.dev',
    })
  })

  test('a build with no endpoint, the tests, the demo and the desktop app send nothing', function (assert) {
    const none = (
      config: Parameters<typeof rumConfigOf>[0],
      page: Parameters<typeof rumConfigOf>[1],
    ) => rumConfigOf(config, page).endpoint
    assert.strictEqual(
      none({ environment: 'production', APP: { ...APP, otlpEndpoint: null } }, {}),
      null,
    )
    assert.strictEqual(none({ environment: 'test', APP }, {}), null)
    assert.strictEqual(none({ environment: 'production', APP }, { kilnDemo: {} }), null)
    assert.strictEqual(none({ environment: 'production', APP }, { kiln: {} }), null)
  })

  test('the service starts no RUM core in the tests', function (assert) {
    const observe = this.owner.lookup('service:observe') as ObserveService
    observe.start()
    assert.strictEqual(observe.rum, null)
  })
})
