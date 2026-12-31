import { module, test } from 'qunit'
import { inShard, shardOf, testIds } from 'kiln/tests/helpers/shard'

module('Unit | the shards of the tests in CI', function () {
  test('each test of the suite is in one shard, and no shard is empty', function (assert) {
    assert.true(testIds().length > 0, `${testIds().length} tests`)
    for (const count of [1, 2, 3, 4, 5]) {
      const shards = Array.from({ length: count }, (_, i) =>
        testIds().filter(id => inShard(id, { index: i + 1, count })),
      )
      assert.deepEqual(shards.flat().sort(), testIds().sort(), `${count} shards`)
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
