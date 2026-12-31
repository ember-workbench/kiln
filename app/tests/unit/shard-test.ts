import { module, test } from 'qunit'
import * as QUnit from 'qunit'
import { inShard, shardOf } from 'kiln/tests/helpers/shard'

/** The ID of each test of this page, from the list of QUnit. */
const ids = () =>
  (QUnit.config as unknown as { modules: { tests: { testId: string }[] }[] }).modules.flatMap(m =>
    m.tests.map(t => t.testId),
  )

module('Unit | the shards of the tests in CI', function () {
  test('each test of the suite is in one shard, and no shard is empty', function (assert) {
    assert.true(ids().length > 0, `${ids().length} tests`)
    for (const count of [1, 2, 3, 4, 5]) {
      const shards = Array.from({ length: count }, (_, i) =>
        ids().filter(id => inShard(id, { index: i + 1, count })),
      )
      assert.deepEqual(shards.flat().sort(), ids().sort(), `${count} shards`)
      assert.true(
        shards.every(shard => shard.length > 0),
        `${count} shards with tests`,
      )
    }
  })

  test('the query of the page gives the shard, and a wrong one stops the run', function (assert) {
    assert.strictEqual(shardOf('?hidepassed'), null)
    assert.deepEqual(shardOf('?hidepassed&shard=2%2F3'), { index: 2, count: 3 })
    for (const text of ['4/3', '0/3', '1', 'x/3', ''])
      assert.throws(() => shardOf(`?shard=${text}`), /is not <n>\/<count>/)
  })
})
