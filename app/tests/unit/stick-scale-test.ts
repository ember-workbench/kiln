import { module, test } from 'qunit'
import { axisEndOf, fitScale } from 'kiln/components/story-stick/scale'

module('Unit | the scale of the story stick page (board Stick)', function () {
  test('the axis ends at the next step over the last end, as the 0 to 55 of board Stick', function (assert) {
    const bars = [
      { end: 13, range: { from: 11, to: 16 } },
      { end: 41, range: { from: 37, to: 49 } },
    ]
    const band = {
      label: 'The plan ends',
      from: 30,
      to: 53,
      marks: [{ at: 38, label: 'median 38' }],
    }
    assert.strictEqual(axisEndOf(bars, band, 5), 55)
    assert.strictEqual(axisEndOf([{ end: 55 }], null, 5), 55)
  })

  test('the chart fills the frame, and keeps the scale of 860 px at the least', function (assert) {
    // The frame of 2560 px: the track is the width less the column of titles of 280 px.
    assert.strictEqual(fitScale({ frame: 1380, header: 280, axisEnd: 55, least: 10.5 }), 20)
    // A narrow frame scrolls: the scale stays at the least.
    assert.strictEqual(fitScale({ frame: 700, header: 280, axisEnd: 55, least: 10.5 }), 10.5)
    // Before the frame is measured, the least.
    assert.strictEqual(fitScale({ frame: 0, header: 280, axisEnd: 55, least: 10.5 }), 10.5)
  })
})
