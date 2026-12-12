import { describe, expect, it } from 'vitest'
import { createRandom } from '@kiln/tracker'
import { RANK, rankBetween } from '@kiln/tracker-docs'

describe('rankBetween', () => {
  it('gives a rank with no neighbour, and at each end', () => {
    const first = rankBetween(null, null)
    expect(rankBetween(null, first) < first).toBe(true)
    expect(rankBetween(first, null) > first).toBe(true)
  })

  it('gives a rank between two adjacent ranks', () => {
    for (const [a, b] of [
      ['a', 'b'],
      ['a', 'a1'],
      ['1', '2'],
      ['01', '1'],
    ] as const) {
      const rank = rankBetween(a, b)
      expect(rank > a && rank < b, `${a} < ${rank} < ${b}`).toBe(true)
      expect(rank).toMatch(RANK)
    }
  })

  it('keeps the order of 500 inserts at random places', () => {
    const random = createRandom(7)
    const ranks: string[] = []
    for (let n = 0; n < 500; n++) {
      const at = Math.floor(random() * (ranks.length + 1))
      ranks.splice(at, 0, rankBetween(ranks[at - 1] ?? null, ranks[at] ?? null))
    }
    expect([...ranks].sort()).toEqual(ranks)
    expect(new Set(ranks).size).toBe(500)
  })

  it('refuses ranks in the wrong order', () => {
    expect(() => rankBetween('b', 'a')).toThrow(RangeError)
  })
})
