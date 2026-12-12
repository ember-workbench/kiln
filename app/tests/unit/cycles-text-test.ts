import { module, test } from 'qunit'
import { readCyclesAnswer, type CurrentWire, type CyclesAnswer } from '@kiln/flags/cycles'
import { cyclesAnswer } from '@kiln/host'
import { headlineOf, noteOf } from 'kiln/components/cycles/text'

/** The answer of the board, with a change to the raw feature now before the read. */
function answerWith(change: (current: CurrentWire) => void): CyclesAnswer {
  const raw = cyclesAnswer()
  change(raw['current'] as CurrentWire)
  return readCyclesAnswer(raw)
}

// The words of the prediction (Kiln Tracker FR-34 and FR-35, WI-32).
module('Unit | the words of the feature cycles (Tracker WI-32)', function () {
  test('says a long prediction in weeks (FR-34)', function (assert) {
    const answer = answerWith(c => {
      c.prediction.days = { p10: 10.5, p50: 14, p90: 21 }
    })
    assert.strictEqual(headlineOf(answer, answer.current!), 'Live in 1.5 to 3 weeks, most likely 2')
  })

  test('says that no similar feature waited as long, and adds no days for the wait (FR-35)', function (assert) {
    const answer = answerWith(c => {
      c.stage = 'wait'
      c.prediction.beyond = true
    })
    assert.true(
      noteOf(answer, answer.current!).endsWith(
        'No similar feature waited as long, so Kiln adds no days for the wait.',
      ),
    )
  })

  test('names the stage when a feature takes longer than each similar feature (FR-35)', function (assert) {
    const answer = answerWith(c => {
      c.prediction.beyond = true
    })
    assert.true(
      noteOf(answer, answer.current!).endsWith(
        'No similar feature took as long in its rollout, so Kiln adds no days for the rollout.',
      ),
    )
  })
})
