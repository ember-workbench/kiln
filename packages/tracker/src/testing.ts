// The rules of every key ledger, as one set of Vitest tests (Kiln Tracker PRD FR-37 and WI-33).
// `MemoryKeyLedger` runs them in `tests/keys.test.ts`. The key ledger on Postgres runs the same
// tests in `@kiln/db`, on PGlite in the gate and on a real server in CI (WI-34). Only the tests
// import this module.
import { describe, expect, it } from 'vitest'
import { KeyProblem } from './enums.ts'
import { parseKey, type KeyLedger, type KeyResult } from './keys.ts'

const value = <T>(result: KeyResult<T>): T => {
  if (!result.ok) throw new Error(`Refused: ${result.problem.value}`)
  return result.value
}
const problem = <T>(result: KeyResult<T>) => (result.ok ? null : result.problem)

/**
 * Runs the rules of the key ledgers on the ledgers that `make` gives. Each test calls `make` once,
 * and needs a ledger with no team and no issue.
 */
export function describeLedger(name: string, make: () => KeyLedger | Promise<KeyLedger>) {
  const T0 = Date.UTC(2026, 11, 6)
  /** A ledger with the team KLN, and the issues a, b and c with KLN-1, KLN-2 and KLN-3. */
  async function kiln() {
    const ledger = await make()
    expect(await ledger.createTeam('team-kln', 'KLN')).toEqual({ ok: true, value: 'KLN' })
    value(
      await ledger.assign('team-kln', [
        { id: 'a', createdAt: T0 },
        { id: 'b', createdAt: T0 + 1 },
        { id: 'c', createdAt: T0 + 2 },
      ]),
    )
    return ledger
  }

  describe(`${name}: the server gives the numbers (DEC-11)`, () => {
    it('gives the next numbers in order of the time each issue was made, then of its ID', async () => {
      const ledger = await make()
      value(await ledger.createTeam('team-kln', 'KLN'))
      const assigned = value(
        await ledger.assign('team-kln', [
          { id: 'late', createdAt: T0 + 5 },
          { id: 'z-offline', createdAt: T0 },
          { id: 'a-offline', createdAt: T0 },
        ]),
      )

      expect(assigned).toEqual([
        { issue: 'a-offline', key: 'KLN-1', fresh: true },
        { issue: 'z-offline', key: 'KLN-2', fresh: true },
        { issue: 'late', key: 'KLN-3', fresh: true },
      ])
    })

    it('gives two issues that two offline clients made at the same time two numbers', async () => {
      const ledger = await make()
      value(await ledger.createTeam('team-kln', 'KLN'))
      const first = value(await ledger.assign('team-kln', [{ id: 'from-ann', createdAt: T0 }]))
      const second = value(await ledger.assign('team-kln', [{ id: 'from-bob', createdAt: T0 }]))

      expect([first[0]?.key, second[0]?.key]).toEqual(['KLN-1', 'KLN-2'])
    })

    it('gives an issue its key once, when the same update comes again', async () => {
      const ledger = await kiln()

      expect(value(await ledger.assign('team-kln', [{ id: 'b', createdAt: T0 + 1 }]))).toEqual([
        { issue: 'b', key: 'KLN-2', fresh: false },
      ])
      expect(value(await ledger.assign('team-kln', [{ id: 'd', createdAt: T0 + 3 }]))[0]?.key).toBe(
        'KLN-4',
      )
    })

    it('refuses a team that does not exist', async () => {
      const ledger = await make()

      expect(problem(await ledger.assign('team-x', [{ id: 'a', createdAt: T0 }]))).toBe(
        KeyProblem.UnknownTeam,
      )
    })
  })

  describe(`${name}: a team key`, () => {
    it('refuses a key with the wrong form, a key in use, and a second key for a team', async () => {
      const ledger = await kiln()

      expect(problem(await ledger.createTeam('team-x', 'kln'))).toBe(KeyProblem.BadPrefix)
      expect(problem(await ledger.createTeam('team-x', '9X'))).toBe(KeyProblem.BadPrefix)
      expect(problem(await ledger.createTeam('team-x', 'KLN'))).toBe(KeyProblem.PrefixInUse)
      expect(problem(await ledger.createTeam('team-kln', 'NEW'))).toBe(KeyProblem.TeamExists)
    })
  })

  describe(`${name}: a number is never used again`, () => {
    it('keeps the number of an issue that moved to another team', async () => {
      const ledger = await kiln()
      value(await ledger.createTeam('team-ops', 'OPS'))
      value(await ledger.move('b', 'team-ops'))

      expect(value(await ledger.assign('team-kln', [{ id: 'd', createdAt: T0 + 9 }]))[0]?.key).toBe(
        'KLN-4',
      )
      expect((await ledger.resolve('KLN-2'))?.issue).toBe('b')
    })

    it('finds no issue for a number that the team never gave', async () => {
      const ledger = await kiln()

      expect(await ledger.resolve('KLN-99')).toBeNull()
      expect(await ledger.resolve('ABC-1')).toBeNull()
      expect(await ledger.resolve('not a key')).toBeNull()
    })
  })

  describe(`${name}: an issue moves to another team (DEC-15)`, () => {
    it('gets a new key in the new team, and its old key stays an alias', async () => {
      const ledger = await kiln()
      value(await ledger.createTeam('team-ops', 'OPS'))

      expect(await ledger.move('b', 'team-ops')).toEqual({ ok: true, value: 'OPS-1' })
      expect(await ledger.keyOf('b')).toBe('OPS-1')
      expect(await ledger.resolve('kln-2')).toEqual({ issue: 'b', key: 'OPS-1', alias: true })
      expect(await ledger.resolve('OPS-1')).toEqual({ issue: 'b', key: 'OPS-1', alias: false })
      expect(await ledger.aliasesOf('b')).toEqual(['KLN-2'])
    })

    it('gets its old key again when it moves back', async () => {
      const ledger = await kiln()
      value(await ledger.createTeam('team-ops', 'OPS'))
      value(await ledger.move('b', 'team-ops'))

      expect(await ledger.move('b', 'team-kln')).toEqual({ ok: true, value: 'KLN-2' })
      expect(await ledger.aliasesOf('b')).toEqual(['OPS-1'])
    })

    it('keeps its key when it moves to its own team', async () => {
      const ledger = await kiln()

      expect(await ledger.move('a', 'team-kln')).toEqual({ ok: true, value: 'KLN-1' })
    })

    it('refuses an issue with no key and a team that does not exist', async () => {
      const ledger = await kiln()

      expect(problem(await ledger.move('not-synced', 'team-kln'))).toBe(KeyProblem.UnknownIssue)
      expect(problem(await ledger.move('a', 'team-x'))).toBe(KeyProblem.UnknownTeam)
    })
  })

  describe(`${name}: a team changes its key`, () => {
    it('changes each key of the team, and the old prefix stays an alias', async () => {
      const ledger = await kiln()

      expect(await ledger.renameTeam('team-kln', 'KIL')).toEqual({ ok: true, value: 'KIL' })
      expect(await ledger.keyOf('a')).toBe('KIL-1')
      expect(await ledger.resolve('KLN-1')).toEqual({ issue: 'a', key: 'KIL-1', alias: true })
      expect(await ledger.aliasesOf('a')).toEqual(['KLN-1'])
      expect(await ledger.prefixes()).toEqual(['KIL', 'KLN'])
    })

    it('keeps the old prefix for this team only, and lets the team take it back', async () => {
      const ledger = await kiln()
      value(await ledger.renameTeam('team-kln', 'KIL'))

      expect(problem(await ledger.createTeam('team-x', 'KLN'))).toBe(KeyProblem.PrefixInUse)
      expect(await ledger.renameTeam('team-kln', 'KLN')).toEqual({ ok: true, value: 'KLN' })
      expect(await ledger.keyOf('a')).toBe('KLN-1')
      expect(await ledger.resolve('KIL-1')).toEqual({ issue: 'a', key: 'KLN-1', alias: true })
    })

    it('finds a moved issue by the old prefix of its first team', async () => {
      const ledger = await kiln()
      value(await ledger.createTeam('team-ops', 'OPS'))
      value(await ledger.move('c', 'team-ops'))
      value(await ledger.renameTeam('team-kln', 'KIL'))

      expect(await ledger.resolve('KLN-3')).toEqual({ issue: 'c', key: 'OPS-1', alias: true })
      expect(await ledger.aliasesOf('c')).toEqual(['KIL-3', 'KLN-3'])
    })
  })

  describe(`${name}: the old keys of an import (FR-27)`, () => {
    it('finds an imported issue by its key in Linear, Jira or GitHub', async () => {
      const ledger = await kiln()
      value(await ledger.addAlias('ENG-12', 'a'))
      value(await ledger.addAlias('ember-workbench/kiln#40', 'b'))

      expect(await ledger.resolve('eng-12')).toEqual({ issue: 'a', key: 'KLN-1', alias: true })
      expect(await ledger.resolve('ember-workbench/kiln#40')).toEqual({
        issue: 'b',
        key: 'KLN-2',
        alias: true,
      })
      expect(await ledger.aliasesOf('a')).toEqual(['ENG-12'])
    })

    it('refuses an old key of another issue, a key of a Kiln team, and an issue with no key', async () => {
      const ledger = await kiln()
      value(await ledger.addAlias('ENG-12', 'a'))

      expect(await ledger.addAlias('ENG-12', 'a')).toEqual({ ok: true, value: 'ENG-12' })
      expect(problem(await ledger.addAlias('ENG-12', 'b'))).toBe(KeyProblem.AliasTaken)
      expect(problem(await ledger.addAlias('KLN-9', 'b'))).toBe(KeyProblem.AliasTaken)
      expect(problem(await ledger.addAlias('ENG-13', 'not-synced'))).toBe(KeyProblem.UnknownIssue)
    })

    it('keeps the prefix of an imported key from a new team', async () => {
      const ledger = await kiln()
      value(await ledger.addAlias('ENG-12', 'a'))

      expect(problem(await ledger.createTeam('team-eng', 'ENG'))).toBe(KeyProblem.PrefixInUse)
      expect(problem(await ledger.renameTeam('team-kln', 'ENG'))).toBe(KeyProblem.PrefixInUse)
    })
  })

  describe(`${name}: requests at the same time`, () => {
    it('gives an issue that two syncs send to two teams at once one key, and loses no number', async () => {
      const ledger = await make()
      value(await ledger.createTeam('team-kln', 'KLN'))
      value(await ledger.createTeam('team-ops', 'OPS'))
      const ids = Array.from({ length: 6 }, (_, round) => `both-${round}`)
      for (const [round, id] of ids.entries()) {
        const issue = { id, createdAt: T0 + round }
        const [kln, ops] = await Promise.all([
          ledger.assign('team-kln', [issue]),
          ledger.assign('team-ops', [issue]),
        ])
        const key = await ledger.keyOf(id)

        expect([value(kln!)[0]?.key, value(ops!)[0]?.key]).toEqual([key, key])
      }
      const keys = await Promise.all(ids.map(id => ledger.keyOf(id)))
      const numbersOf = (prefix: string) =>
        keys
          .map(key => parseKey(key ?? ''))
          .filter(key => key?.prefix === prefix)
          .map(key => key?.number ?? 0)
          .toSorted((a, b) => a - b)
      const kln = numbersOf('KLN')
      const ops = numbersOf('OPS')

      expect(kln.length + ops.length).toBe(6)
      expect(kln).toEqual(kln.map((_, index) => index + 1))
      expect(ops).toEqual(ops.map((_, index) => index + 1))
    })

    it('gives each issue its own number when eight syncs come at once', async () => {
      const ledger = await make()
      value(await ledger.createTeam('team-kln', 'KLN'))
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, index) =>
          ledger.assign('team-kln', [{ id: `issue-${index}`, createdAt: T0 }]),
        ),
      )
      const numbers = results.map(result => parseKey(value(result)[0]?.key ?? '')?.number)

      expect(numbers.toSorted((a = 0, b = 0) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    })

    it('gives an issue one key when two syncs of it come at once, and loses no number', async () => {
      const ledger = await make()
      value(await ledger.createTeam('team-kln', 'KLN'))
      const issue = { id: 'twice', createdAt: T0 }
      const [first, second] = await Promise.all([
        ledger.assign('team-kln', [issue]),
        ledger.assign('team-kln', [issue]),
      ])

      expect([value(first!)[0]?.key, value(second!)[0]?.key]).toEqual(['KLN-1', 'KLN-1'])
      expect([value(first!)[0]?.fresh, value(second!)[0]?.fresh].toSorted()).toEqual([false, true])
      expect(value(await ledger.assign('team-kln', [{ id: 'next', createdAt: T0 }]))[0]?.key).toBe(
        'KLN-2',
      )
    })
  })
}
