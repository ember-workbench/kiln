import { module, test } from 'qunit'
import {
  effectText,
  groupNote,
  inFlightNote,
  keyLabel,
  planCard,
  times,
} from 'kiln/components/issues/text'
import { DEFAULT_COLUMNS, ViewState } from 'kiln/components/issues/view-state'
import { IssuesView } from 'kiln/enums'
import { medianWords, projectLoad } from 'kiln/components/planning/text'
import { progressWords } from 'kiln/components/estimates/text'
import { IssueDimension, NONE, NO_FILTERS, type IssueRow } from '@kiln/tracker-docs'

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
    assert.strictEqual(inFlightNote(SUM, 0), 'Likely 0.3 days in total. No issue waits in triage.')
    assert.strictEqual(inFlightNote(0, 2), '2 issues wait in triage.')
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

  test('each group of issues with no value has its words', function (assert) {
    const { Assignee, Project, Cycle, Priority, State } = IssueDimension
    const words = [Assignee, Project, Cycle].map(d => keyLabel(d, NONE, []))
    assert.deepEqual(words, ['No assignee', 'No project', 'No cycle'])
    assert.strictEqual(keyLabel(Assignee, 'dokafor', []), 'dokafor')
    assert.strictEqual(keyLabel(Priority, 'high', []), 'High')
    assert.strictEqual(keyLabel(Priority, 'x', []), 'No priority')
    assert.strictEqual(keyLabel(State, 'gone', []), 'gone')
  })

  test('"All issues" sets each part of the view again, and keeps the layout', function (assert) {
    const state = new ViewState()
    state.saved = 'v1'
    state.layout = IssuesView.Board
    state.filters = { ...NO_FILTERS, assignee: ['dokafor'] }
    state.fields = ['size=M']
    state.group = IssueDimension.Cycle
    state.swimlanes = IssueDimension.Assignee
    state.columns = []

    state.open(null)

    assert.strictEqual(state.saved, '')
    assert.strictEqual(state.layout, IssuesView.Board)
    assert.strictEqual(state.filters, NO_FILTERS)
    assert.deepEqual(state.fields, [])
    assert.strictEqual(state.group, IssueDimension.State)
    assert.strictEqual(state.swimlanes, null)
    assert.strictEqual(state.columns, DEFAULT_COLUMNS)
  })
})
