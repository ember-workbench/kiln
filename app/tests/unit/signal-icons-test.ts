import { module, test } from 'qunit'
import { CircleDashed } from 'lucide'
import { ChecksSignal } from '@kiln/stacks'
import { iconOf } from 'kiln/components/stack-list/signal'

module('Unit | the icons of the signals (board Main and board Stacks)', function () {
  test('Checks run is a dashed circle, as the ◌ of the boards', function (assert) {
    assert.strictEqual(iconOf(ChecksSignal.Running), CircleDashed)
  })
})
