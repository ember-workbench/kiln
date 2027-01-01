// Runs one shard of the tests when the page has `?shard=2/3` (`KILN_EMBER_SHARD` of testem.cjs), as
// a job of CI does. With no shard, each test runs. QUnit reads the filter when a test file calls
// `test()`, so index.html imports this file in a script before the one of the test files.
import * as QUnit from 'qunit'
import { inShard, shardOf, testIds } from './shard'

const shard = shardOf(window.location.search)
const asked = new Set<string>()

// QUnit 2.26 has `testFilter`; its types do not have it yet.
const filterWith = (testFilter: (test: { testId: string }) => boolean) =>
  void Object.assign(QUnit.config, { testFilter })

if (shard)
  filterWith(({ testId }) => {
    asked.add(testId)
    return inShard(testId, shard)
  })

/**
 * Adds a test that fails when the filter came too late: QUnit did not ask about a test, so that
 * test runs in each shard. An error here or in `QUnit.begin` stops the page with no result.
 */
export function checkShard() {
  const late = shard ? testIds().filter(id => !asked.has(id)) : []
  if (late.length === 0) return
  filterWith(() => true)
  QUnit.test('the filter of the shard comes before the test files', assert =>
    assert.strictEqual(late.length, 0, 'the tests that the filter did not see'),
  )
}
