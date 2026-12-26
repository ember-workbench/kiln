import { module, test } from 'qunit'
import { Circle } from 'lucide'
import { ChecksSignal } from '@kiln/stacks'
import { iconOf } from 'kiln/components/stack-list/signal'

module('Unit | the icons of the signals', function () {
  // The app polish: a dashed ring on the rail says "Needs a restack", so Checks run is not dashed.
  test('Checks run is a plain circle', function (assert) {
    assert.strictEqual(iconOf(ChecksSignal.Running), Circle)
  })
})
