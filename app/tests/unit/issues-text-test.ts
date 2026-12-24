import { module, test } from 'qunit'
import { effectText, groupNote, inFlightNote, planCard, times } from 'kiln/components/issues/text'
import { medianWords, projectLoad } from 'kiln/components/planning/text'
import { progressWords } from 'kiln/components/estimates/text'
import type { IssueRow } from '@kiln/tracker-docs'

const row = (median: number) => ({ estimate: { min: null, median, max: null } }) as IssueRow
const SUM = 0.1 + 0.2 // 0.30000000000000004

// A person can type an estimate in hours, so the days are fractions (Kiln Tracker D2).
module('Unit | the words of the issues', function () {
  test('an estimate in hours shows at most two decimals of a day', function (assert) {
    assert.deepEqual(times({ min: 1 / 24, median: 8 / 24, max: 20 / 24 }), {
      median: '0.33 d',
      range: '0.04–0.83',
    })
  })

  test('a sum of days shows at most two decimals', function (assert) {
    assert.strictEqual(groupNote([row(0.1), row(0.2)]), '2 · likely 0.3 days')
    assert.strictEqual(
      inFlightNote(SUM, 0),
      'Likely 0.3 days in total. No issue waits in triage with no estimate.',
    )
    assert.strictEqual(
      effectText({ critical: true, upTo: SUM, slack: 0 }),
      'This range moves the plan end by 0 to 0.3 days. It is on the critical path.',
    )
    assert.strictEqual(
      planCard('Driver', { done: 0.1, left: 0.2 }, null, 0).note,
      'Driver: 0.2 of 0.3 days are left.',
    )
  })

  test('the loads of the projects and of the cycles show at most two decimals', function (assert) {
    assert.strictEqual(projectLoad(2, SUM), '2 issues · likely 0.3 days')
    assert.strictEqual(
      medianWords({ issues: 2, medians: SUM, capacity: 0.1, over: SUM - 0.1 } as never),
      'likely 0.3 of 0.1 days · 0.2 days over',
    )
    assert.strictEqual(
      progressWords({ issues: 2, done: 0.1, left: 0.2, unestimated: 0 } as never),
      '0.1 of 0.3 days done · 0.2 left · 2 issues',
    )
  })
})
