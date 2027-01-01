import * as QUnit from 'qunit'

/** One shard of the tests: `index` is 1 to `count`. */
export interface Shard {
  index: number
  count: number
}

/** The shard of the query of the test page (`?shard=2/3`), or null for all the tests. */
export function shardOf(search: string): Shard | null {
  const text = new URLSearchParams(search).get('shard')
  if (text === null) return null
  const [, index, count] = /^([1-9]\d*)\/([1-9]\d*)$/.exec(text)?.map(Number) ?? []
  if (!index || !count || index > count) throw new Error(`The shard ${text} is not <n>/<count>`)
  return { index, count }
}

/**
 * True when the shard runs the test. QUnit makes `testId` from the names of the module and the
 * test: 8 hex digits. The rest of a division is one number, so each test is in one shard.
 */
export const inShard = (testId: string, { index, count }: Shard): boolean =>
  parseInt(testId, 16) % count === index - 1

/** The ID of each test of this page, from the list of QUnit. */
export const testIds = (): string[] =>
  (QUnit.config as unknown as { modules: { tests: { testId: string }[] }[] }).modules.flatMap(
    module => module.tests.map(test => test.testId),
  )
