import { module, test } from 'qunit'
import { harnessedRoundReview } from '@kiln/host'
import { gatesOf } from 'kiln/polish-review'

module('Unit | the gates of the marker review of a polish round (board PullRequest)', function () {
  test('reads the command of each row of the Gates table of the review', function (assert) {
    assert.deepEqual(gatesOf(harnessedRoundReview(3).bodyHTML), [
      'pnpm lint',
      'pnpm typecheck',
      'pnpm test',
    ])
  })

  test('gives no gates when the review has no Gates heading, or no table after it', function (assert) {
    assert.deepEqual(gatesOf('<h3>Round 1</h3><table><tr><td>pnpm lint</td></tr></table>'), [])
    assert.deepEqual(gatesOf('<h4>Gates</h4><p>None.</p>'), [])
  })

  test('reads only the text of the review: a script in it does not run', function (assert) {
    const html =
      '<h4>Gates</h4><table><tbody><tr><td><code>pnpm test</code><img src=x onerror="window.ran=1"></td></tr></tbody></table>'

    assert.deepEqual(gatesOf(html), ['pnpm test'])
    assert.strictEqual((window as { ran?: number }).ran, undefined)
  })
})
