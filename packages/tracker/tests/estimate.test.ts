import { describe, expect, it } from 'vitest'
import {
  EstimateProblem,
  checkEstimate,
  createRandom,
  drawEstimate,
  formatDays,
  parseDays,
} from '@kiln/tracker'
import { vectors } from './vectors.ts'

describe('the three estimates of an item (Kiln Tracker FR-5 and FR-9)', () => {
  it('accepts a minimum, a median and a maximum in order', () => {
    expect(checkEstimate({ min: 3, median: 5, max: 13 })).toEqual([])
    expect(checkEstimate({ min: 2, median: 2, max: 2 })).toEqual([])
  })

  it('refuses a minimum over the median, and says why', () => {
    const problems = checkEstimate({ min: 8, median: 5, max: 13 })

    expect(problems).toEqual([EstimateProblem.MinOverMedian])
    expect(problems[0]?.word).toBe('The optimistic time must not be over the likely time.')
  })

  it('refuses a median over the maximum', () => {
    expect(checkEstimate({ min: 3, median: 13, max: 8 })).toEqual([EstimateProblem.MedianOverMax])
  })

  it('asks for all three numbers', () => {
    expect(checkEstimate({ min: null, median: 5, max: 8 })).toEqual([EstimateProblem.Missing])
    expect(checkEstimate({ median: 5 })).toEqual([EstimateProblem.Missing])
  })

  it('refuses 0, a negative number and a number that is not finite', () => {
    expect(checkEstimate({ min: 0, median: 5, max: 8 })).toEqual([EstimateProblem.NotPositive])
    expect(checkEstimate({ min: 1, median: 5, max: Infinity })).toEqual([
      EstimateProblem.NotPositive,
    ])
  })

  it('accepts any time more than 0: there is no scale', () => {
    expect(checkEstimate({ min: 0.5, median: 1.5, max: 4 })).toEqual([])
    expect(Object.keys(EstimateProblem)).not.toContain('OffScale')
  })
})

describe('the time of an estimate in days (D2)', () => {
  it('reads a number of days, and the units h, d and w', () => {
    expect(parseDays('2')).toBe(2)
    expect(parseDays('1.5')).toBe(1.5)
    expect(parseDays('2d')).toBe(2)
    expect(parseDays('6h')).toBe(0.25)
    expect(parseDays('1w')).toBe(7)
    expect(parseDays(' 3 d ')).toBe(3)
    expect(parseDays('2W')).toBe(14)
  })

  it('reads an empty field or text that is not a time as no time', () => {
    expect(parseDays('')).toBeNull()
    expect(parseDays('soon')).toBeNull()
    expect(parseDays('2x')).toBeNull()
  })

  it('writes days: whole above 10, else to the half day, and hours under 1 day', () => {
    expect(formatDays(12.4)).toBe('12 d')
    expect(formatDays(2.3)).toBe('2.5 d')
    expect(formatDays(0.25)).toBe('6 h')
    expect(formatDays(0)).toBe('0 d')
  })
})

describe('the draw from a range (Kiln Tracker FR-6)', () => {
  it('gives the numbers of the shared vectors for the seed 7', () => {
    const random = createRandom(vectors.seed)
    expect(Array.from({ length: vectors.random.length }, () => random())).toEqual(vectors.random)
  })

  it('draws from a three-point estimate as the vectors say', () => {
    const random = createRandom(vectors.seed)
    const draws = vectors.draws.values.map(() => drawEstimate(random, vectors.draws.estimate))
    draws.forEach((draw, index) =>
      expect(draw).toBeCloseTo(vectors.draws.values[index] as number, 9),
    )
  })

  it('gives the median for a range with no width, and 0 for a median of 0', () => {
    const random = createRandom(1)
    expect(drawEstimate(random, { min: 5, median: 5, max: 5 })).toBe(5)
    expect(drawEstimate(random, { min: 0, median: 0, max: 0 })).toBe(0)
  })

  it('lands under the minimum in about 1 run of 10, and over the maximum in about 1 of 10', () => {
    const random = createRandom(11)
    const estimate = { min: 2, median: 3, max: 8 }
    const draws = Array.from({ length: 20_000 }, () => drawEstimate(random, estimate))
    const share = (test: (value: number) => boolean) => draws.filter(test).length / draws.length

    expect(share(value => value < 2)).toBeCloseTo(0.1, 1)
    expect(share(value => value > 8)).toBeCloseTo(0.1, 1)
    expect(share(value => value < 3)).toBeCloseTo(0.5, 1)
  })
})
