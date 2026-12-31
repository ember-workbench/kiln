// Runs one shard of the tests when the page has `?shard=2/3` (`KILN_EMBER_SHARD` of testem.cjs), as
// a job of CI does. With no shard, each test runs. QUnit reads the filter when a test file calls
// `test()`, so index.html imports this file in a script before the one of the test files.
import * as QUnit from 'qunit'
import { inShard, shardOf, testIds } from './shard'

const shard = shardOf(window.location.search)
if (shard) {
  const asked = new Set<string>()
  // QUnit 2.26 has `testFilter`; its types do not have it yet.
  Object.assign(QUnit.config, {
    testFilter: ({ testId }: { testId: string }) => {
      asked.add(testId)
      return inShard(testId, shard)
    },
  })
  // A test that QUnit did not ask about runs in each shard: the filter came too late.
  QUnit.begin(() => {
    const late = testIds().filter(id => !asked.has(id))
    if (late.length > 0) throw new Error(`The shard filter did not see ${late.length} tests`)
  })
}
