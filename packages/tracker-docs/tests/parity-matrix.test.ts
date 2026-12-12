// The parity matrix of the Kiln Tracker one-pager (Kiln Tracker WI-26). The PRD goal: by step 10,
// each row of the matrix has a test. spec/parity.json names the tests of each row. This file
// checks that each named test exists, so a renamed or deleted test breaks the matrix here.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

interface Row {
  feature: string
  step: string
  tests: { file: string; title: string }[]
}

const root = new URL('../../../', import.meta.url)
const matrix = JSON.parse(
  readFileSync(new URL('../spec/parity.json', import.meta.url), 'utf8'),
) as {
  rows: Row[]
}

describe('the parity matrix (FR-29)', () => {
  it('has the 27 rows of the one-pager', () => {
    expect(matrix.rows).toHaveLength(27)
  })

  for (const row of matrix.rows.filter(row => row.step !== 'None'))
    it(`has a test for "${row.feature}"`, () => {
      expect(row.tests.length).toBeGreaterThan(0)
      for (const { file, title } of row.tests) {
        const source = readFileSync(new URL(file, root), 'utf8')
        expect(source, `${file} has no test "${title}"`).toContain(`'${title}'`)
      }
    })
})
