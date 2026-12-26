// The answer of GET /operate (Kiln Tracker WI-6): the server writes it, and the app reads it as a
// Millwork value. The steps of a rollout are those of the Operate board.
import { describe, expect, it } from 'vitest'
import { FlagControl, FlagStatus, ROLLOUT_STEPS, nextStep, readOperateAnswer } from '@kiln/flags'

const answer = {
  environment: 'production',
  environments: ['development', 'production'],
  flags: [
    {
      key: 'tracker.story-stick',
      source: 'benchdog',
      exposure: 0.25,
      groups: ['owners'],
      status: 'rolling-out',
      link: null,
    },
  ],
  audit: [
    {
      action: 'flag.update',
      flag: 'tracker.story-stick',
      actor: 'Kiln',
      reason: 'octocat stepped the rollout in Kiln',
      at: '2026-12-06T21:00:00Z',
      before: 0.05,
      after: 0.25,
    },
  ],
  sources: [
    { kind: 'benchdog', connected: true, via: null, polledAt: null, error: null },
    {
      kind: 'waffle',
      connected: true,
      via: 'database',
      polledAt: '2026-12-06T20:58:00Z',
      error: null,
    },
  ],
  filed: [
    {
      key: 'OPS-1',
      team: 'OPS',
      title: 'The rollout of tracker.story-stick halted: client errors 2.6%',
      state: 'Triage',
      category: 'triage',
      priority: 'urgent',
      kind: 'rollout-halted',
      likelyDays: null,
      at: '2026-12-06T20:50:00Z',
    },
  ],
}

describe('the answer of Operate', () => {
  it('reads the answer of the server', () => {
    const read = readOperateAnswer(answer)
    expect(read.flags[0]?.groups).toEqual(['owners'])
    expect(read.environments).toEqual(['development', 'production'])
    expect([read.flags[0]?.key, read.flags[0]?.exposure]).toEqual(['tracker.story-stick', 0.25])
    expect(read.audit[0]?.before).toBe(0.05)
    expect(read.sources.map(source => [source.kind, source.via])).toEqual([
      ['benchdog', null],
      ['waffle', 'database'],
    ])
    expect(read.filed.map(issue => [issue.key, issue.state, issue.kind])).toEqual([
      ['OPS-1', 'Triage', 'rollout-halted'],
    ])
  })

  it('refuses an answer with a bad field, and names Operate', () => {
    const bad = { ...answer, flags: [{ ...answer.flags[0], exposure: 'a lot' }] }
    expect(() => readOperateAnswer(bad)).toThrow(/Kiln cannot read the answer of Operate/)
  })

  it('knows each status of a flag', () => {
    expect(FlagStatus.valueFor('rolling-out')).toBe(FlagStatus.RollingOut)
    expect(FlagStatus.Halted.word).toBe('Halted')
  })
})

describe('the controls of a Benchdog rollout', () => {
  it('are step, halt and restart, the last part of POST /operate/flags/{key}/{control}', () => {
    expect(FlagControl.values.map(control => control.value)).toEqual(['step', 'halt', 'restart'])
    expect(FlagControl.valueFor('halt')).toBe(FlagControl.Halt)
    expect(FlagControl.valueFor('delete')).toBeUndefined()
  })
})

describe('the steps of a rollout', () => {
  it('are 5%, 25%, 50% and 100%', () => {
    expect(ROLLOUT_STEPS).toEqual([5, 25, 50, 100])
  })

  it('gives the next step after a percent, or null at 100%', () => {
    expect(nextStep(0)).toBe(5)
    expect(nextStep(5)).toBe(25)
    expect(nextStep(30)).toBe(50)
    expect(nextStep(100)).toBeNull()
  })
})
