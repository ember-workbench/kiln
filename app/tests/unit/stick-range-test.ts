import { module, test } from 'qunit'
import { setupTest } from 'ember-qunit'
import { settled } from '@ember/test-helpers'
import { latticeLinksV2 } from '@kiln/host'
import { parseLinks, workItemsOf } from '@kiln/stacks'
import { outlookOf, simulateStick, teamHistory } from '@kiln/tracker'
import type StickRangeService from 'kiln/services/stick-range'

const request = () => ({
  items: workItemsOf(
    parseLinks(JSON.stringify(latticeLinksV2())),
    'prd/2026-12-04-template-configuration',
  ),
  mode: 'blockers',
  lanes: {},
  remaining: false,
})

// The range of a plan comes from a Web Worker (Kiln Tracker FR-6, NFR-1). The stick shows the
// medians first, so the range is null until the worker answers.
module('Unit | the range of a plan, from a Web Worker (Tracker FR-6, NFR-1)', function (hooks) {
  setupTest(hooks)

  test('gives no range while the worker runs, then the range of the engine', async function (assert) {
    const ranges = this.owner.lookup('service:stick-range') as StickRangeService

    assert.strictEqual(ranges.of(request()), null)
    await settled()

    assert.deepEqual(ranges.of(request()), simulateStick(request()))
  })

  test('keeps the range of a request, so a second read does not run again', async function (assert) {
    const ranges = this.owner.lookup('service:stick-range') as StickRangeService
    ranges.of(request())
    await settled()

    const again = { ...request(), remaining: true }
    assert.notStrictEqual(ranges.of(request()), null)
    assert.strictEqual(ranges.of(again), null)
    await settled()
    assert.deepEqual(ranges.of(again), simulateStick(again))
  })

  test('gives the outlook of the forecast panel from the worker (FR-24)', async function (assert) {
    const ranges = this.owner.lookup('service:stick-range') as StickRangeService
    const outlook = { ...request(), history: teamHistory([]) }

    assert.strictEqual(ranges.outlook(outlook), null)
    await settled()

    assert.deepEqual(ranges.outlook(outlook), outlookOf(outlook))
  })

  test('runs the engine on the page when the browser refuses the worker (NFR-1)', async function (assert) {
    const real = globalThis.Worker
    globalThis.Worker = class {
      constructor() {
        throw new Error('no worker')
      }
    } as unknown as typeof Worker
    try {
      const ranges = this.owner.lookup('service:stick-range') as StickRangeService
      const outlook = { ...request(), history: teamHistory([]) }

      assert.strictEqual(ranges.of(request()), null)
      assert.strictEqual(ranges.outlook(outlook), null)
      await settled()

      assert.deepEqual(ranges.of(request()), simulateStick(request()))
      assert.deepEqual(ranges.outlook(outlook), outlookOf(outlook))
    } finally {
      globalThis.Worker = real
    }
  })
})
