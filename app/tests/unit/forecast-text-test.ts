import { module, test } from 'qunit'
import { planCard } from 'kiln/components/issues/text'
import { checkWords, daysWords } from 'kiln/components/estimates/text'

const driver = { done: 3, left: 15 }

// The words of the Plan card and of the insights of the estimates (Kiln Tracker WI-23).
module('Unit | the words of the forecasts and the insights (Tracker WI-23)', function () {
  test('the Plan card gives the forecast in weeks, as the Issues board does (FR-24)', function (assert) {
    const days = { p10: 7, p50: 10.5, p90: 21 }
    assert.deepEqual(
      planCard('Playwright driver', driver, { ready: true, days, spans: [], chances: [] }, 28),
      {
        big: '1 to 3 weeks',
        note: 'Playwright driver: 15 of 18 days are left, most likely 1.5 weeks.',
      },
    )
  })

  test('with 6 Live issues, the Plan card says that a forecast needs 20, in days only (FR-24)', function (assert) {
    assert.deepEqual(
      planCard('Playwright driver', driver, { ready: false, live: 6, need: 20 }, 6),
      {
        big: '15 days',
        note: 'Playwright driver: 15 of 18 days are left. A forecast needs 20 Live issues, and the team has 6.',
      },
    )
  })

  test('the Plan card says that the forecast runs before the worker answers', function (assert) {
    assert.deepEqual(planCard('Playwright driver', driver, null, 28), {
      big: 'The forecast runs',
      note: 'Playwright driver: 15 of 18 days are left.',
    })
  })

  test('the range check gives the rate and the target of 80% (FR-25)', function (assert) {
    const insights = { live: 50, inside: 37, rate: 0.74, width: 2.5, bias: 1, sizes: [] }
    assert.strictEqual(
      checkWords(insights, 'KLN'),
      '37 of 50 Live issues of KLN landed inside their range: 74%. The target is 80%, so the range hints get wider. The pessimistic time is 2.5 times the optimistic time, as a median. The team takes 1 times its likely time to Live, as a median.',
    )
    assert.strictEqual(
      checkWords({ ...insights, live: 0, inside: 0, rate: 0 }, 'KLN'),
      'No Live issue yet. The check of the ranges starts with the first one.',
    )
  })

  test('the times of a size give one number when they do not spread', function (assert) {
    assert.strictEqual(daysWords({ p10: 1, p50: 1, p90: 1 }), '1 day')
    assert.strictEqual(daysWords({ p10: 2, p50: 4, p90: 8 }), '2 to 8 days, most likely 4')
  })
})
