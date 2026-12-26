import { module, test } from 'qunit'
import { FrameLayout, Layout, Tab, View } from 'kiln/enums'
import { frameLayoutFor, layoutFor } from 'kiln/components/stack-list/layout'

// The closed sets of the app are real enums (rebuild FR-7). A value from the URL or from a
// width becomes a member, and an unknown value gives undefined.
module('Unit | the enums of the app (rebuild FR-7)', function () {
  test('has the three views of the list in order, each with its label (FR-6)', function (assert) {
    assert.deepEqual(
      View.values.map(view => [view.value, view.label]),
      [
        ['tree', 'Tree'],
        ['cards', 'Cards'],
        ['graph', 'Graph'],
      ],
    )
    assert.strictEqual(View.valueFor('cards'), View.Cards)
    assert.strictEqual(View.valueFor('board'), undefined)
  })

  test('has the six tabs of the PR frame in order, each with its label (FR-9, FR-16)', function (assert) {
    assert.deepEqual(
      Tab.values.map(tab => [tab.value, tab.label]),
      [
        ['conversation', 'Conversation'],
        ['commits', 'Commits'],
        ['checks', 'Checks'],
        ['files', 'Files changed'],
        ['documents', 'Documents'],
        ['polish', 'Polish'],
      ],
    )
    assert.strictEqual(Tab.valueFor('files'), Tab.Files)
    assert.strictEqual(Tab.valueFor('reviews'), undefined)
  })

  test('gives the layout of the list for a width (FR-24)', function (assert) {
    assert.strictEqual(layoutFor(599), Layout.Phone)
    assert.strictEqual(layoutFor(600), Layout.Wide)
    assert.deepEqual(
      Layout.values.map(layout => layout.value),
      ['phone', 'wide'],
    )
  })

  test('gives the layout of the PR frame for a width (FR-24, FR-25)', function (assert) {
    assert.strictEqual(frameLayoutFor(599), FrameLayout.Phone)
    assert.strictEqual(frameLayoutFor(600), FrameLayout.Panes)
    assert.strictEqual(frameLayoutFor(1023), FrameLayout.Panes)
    assert.strictEqual(frameLayoutFor(1024), FrameLayout.Desktop)
  })
})
