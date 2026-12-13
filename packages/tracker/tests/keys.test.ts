import { describe, expect, it } from 'vitest'
import { findIssue } from '@kiln/stacks'
import {
  KeyProblem,
  MemoryKeyLedger,
  branchName,
  displayKey,
  formatKey,
  parseKey,
  type KeyResult,
} from '@kiln/tracker'
import { describeLedger } from '@kiln/tracker/testing'

const value = <T>(result: KeyResult<T>): T => {
  if (!result.ok) throw new Error(`Refused: ${result.problem.value}`)
  return result.value
}

describe('the text of a key (Kiln Tracker FR-37)', () => {
  it('reads a key in any case, with the prefix in capitals', () => {
    expect(parseKey('KLN-14')).toEqual({ prefix: 'KLN', number: 14 })
    expect(parseKey('kln-14')).toEqual({ prefix: 'KLN', number: 14 })
    expect(parseKey(' OPS_2-7 ')).toEqual({ prefix: 'OPS_2', number: 7 })
  })

  it('refuses a text that is not a key', () => {
    for (const text of ['KLN14', 'KLN-0', 'KLN-014', 'KLN-1a', '9LN-1', 'KLN-new', 'owner/repo#12'])
      expect(parseKey(text)).toBeNull()
  })

  it('writes a key, and shows KLN-new for an issue with no key yet (FR-9)', () => {
    expect(formatKey('KLN', 23)).toBe('KLN-23')
    expect(displayKey(null, 'KLN')).toBe('KLN-new')
    expect(displayKey('KLN-23', 'KLN')).toBe('KLN-23')
  })
})

describe('the branch name of an issue (FR-37)', () => {
  it('starts with the key in lower case, then the title', () => {
    expect(branchName('KLN-14', 'Story stick: edits!')).toBe('kln-14-story-stick-edits')
    expect(branchName('KLN-15', 'Café crème for the  team')).toBe('kln-15-cafe-creme-for-the-team')
  })

  it('cuts a long title at a word, under 60 characters', () => {
    const name = branchName(
      'KLN-16',
      'Make the story stick draw one thousand bars in less than one hundred milliseconds',
    )

    expect(name).toBe('kln-16-make-the-story-stick-draw-one-thousand-bars-in-less')
    expect(name!.length).toBeLessThanOrEqual(60)
  })

  it('gives no branch name before the first sync', () => {
    expect(branchName(null, 'Story stick edits')).toBeNull()
  })

  it('gives a name that the links of a pull request read back (FR-15)', () => {
    const head = branchName('KLN-14', 'Story stick edits') as string

    expect(
      findIssue({ repo: 'ember-workbench/kiln', head, title: '', body: '' }, new Set(['KLN']))?.id,
    ).toBe('KLN-14')
  })
})

describe('the links of a pull request, on the memory ledger (FR-15)', () => {
  it('reads a branch with an old prefix, and opens the issue by its key now', async () => {
    const ledger = new MemoryKeyLedger()
    value(await ledger.createTeam('team-kln', 'KLN'))
    value(
      await ledger.assign('team-kln', [
        { id: 'a', createdAt: 1 },
        { id: 'b', createdAt: 2 },
      ]),
    )
    value(await ledger.renameTeam('team-kln', 'KIL'))
    const found = findIssue(
      { repo: 'ember-workbench/kiln', head: 'kln-2-story-stick', title: '', body: '' },
      new Set(await ledger.prefixes()),
    )

    expect(found?.id).toBe('KLN-2')
    expect(await ledger.resolve(found!.id)).toEqual({ issue: 'b', key: 'KIL-2', alias: true })
  })
})

describeLedger('MemoryKeyLedger', () => new MemoryKeyLedger())

describe('the problems of a key', () => {
  it('say what to do', () => {
    expect(KeyProblem.UnknownIssue.word).toBe(
      'This issue has no key yet. It gets one at its first sync.',
    )
    expect(KeyProblem.PrefixInUse.word).toBe('Another team uses this key, or used it before.')
  })
})
