// The views of the issue list and the issue panel (Kiln Tracker WI-13), on the team HAR of the
// design data set.
import { describe, expect, it } from 'vitest'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { StateCategory } from '@kiln/tracker'
import {
  ActorKind,
  inFlight,
  issueStick,
  NO_ASSIGNEE,
  listedIssues,
  liveRecords,
  planEffect,
  rangeTally,
  StageMark,
  sizeHint,
  stagesOf,
  TeamDoc,
  type Author,
} from '@kiln/tracker-docs'
import { HAR_NOW, harId, harTeam } from '@kiln/tracker-docs/testing'

const engine = yjsEngine({ now: () => 0 })
const har = () => harTeam(engine)
// In release and Live come from the server, not from a person.
const SERVER: Author = { actor: { kind: ActorKind.Server, id: 'kiln' }, at: 5, origin: 'kiln' }
const ANA: Author = { actor: { kind: ActorKind.Person, id: 'ana' }, at: 5, origin: 'ana' }

describe('the list (WI-13)', () => {
  it('lists the open issues and the issues that went Live in the last 14 days', () => {
    const rows = listedIssues(har(), HAR_NOW)
    expect(rows.map(row => row.key)).toEqual([
      'HAR-67',
      'HAR-63',
      'HAR-60',
      'HAR-61',
      'HAR-62',
      'HAR-64',
      'HAR-65',
      'HAR-59',
      'HAR-55',
    ])
    expect(rows[0]).toMatchObject({ category: StateCategory.Triage, stateName: 'Triage' })
    expect(rows[4]).toMatchObject({ title: 'The Playwright driver', stateName: 'In review' })
  })

  it('counts the issues in flight and the sum of their medians', () => {
    expect(inFlight(har())).toEqual({ count: 6, medians: 23, triage: 1, unestimated: 1 })
  })
})

describe('the stages of an issue', () => {
  it('gives the days of each stage, and the days so far of the stage now', () => {
    const doc = har()
    expect(stagesOf(doc, harId(62), HAR_NOW)).toEqual([
      { label: 'In progress', state: StageMark.Done, days: 3 },
      { label: 'In review', state: StageMark.Now, days: 2 },
      { label: 'Merged', state: StageMark.Next, days: null },
      { label: 'In release', state: StageMark.Next, days: null },
      { label: 'Live', state: StageMark.Next, days: null },
    ])
    expect(stagesOf(doc, harId(59), HAR_NOW).map(s => [s.state, s.days])).toEqual([
      [StageMark.Done, 2],
      [StageMark.Done, 1],
      [StageMark.Done, null],
      [StageMark.Now, 3],
      [StageMark.Next, null],
    ])
    expect(stagesOf(doc, harId(55), HAR_NOW).at(-1)).toEqual({
      label: 'Live',
      state: StageMark.Now,
      days: null,
    })
    expect(stagesOf(doc, harId(64), HAR_NOW).every(s => s.state === StageMark.Next)).toBe(true)
  })

  it('counts part of a day as one day', () => {
    expect(stagesOf(har(), harId(63), HAR_NOW)[0]).toEqual({
      label: 'In progress',
      state: StageMark.Now,
      days: 1,
    })
  })
})

// The demo of the site has one clock: the team HAR takes it, so each time stays the same.
describe('the team HAR at another time', () => {
  it('moves each time of the history with the time that it gets', () => {
    const now = HAR_NOW - 3 * 86_400_000
    const doc = harTeam(engine, now)

    expect(stagesOf(doc, harId(62), now)).toEqual(stagesOf(har(), harId(62), HAR_NOW))
  })
})

describe('the history of the team', () => {
  it('reads each Live issue as a record of the forecast', () => {
    const records = liveRecords(har())
    expect(records).toHaveLength(28)
    expect(records.every(r => r.startedAt <= r.mergedAt && r.mergedAt <= r.liveAt)).toBe(true)
  })

  it('makes no record of a Live issue with no start or no merge in its history', () => {
    const doc = new TeamDoc(engine.create())
    doc.createTeam({ name: 'Kiln' }, ANA)
    const estimate = { min: 1, median: 2, max: 3 }
    const [none, start, both] = [1, 2, 3].map(() =>
      doc.createIssue({ title: 'One', estimate, state: 'todo' }, ANA),
    ) as [string, string, string]
    doc.move(none, 'in-release', SERVER)
    doc.move(none, 'live', SERVER)
    doc.move(start, 'started', ANA)
    doc.move(start, 'live', SERVER)
    expect(liveRecords(doc)).toEqual([])
    doc.move(both, 'started', ANA)
    doc.move(both, 'in-release', SERVER)
    doc.move(both, 'live', SERVER)
    expect(liveRecords(doc)).toEqual([
      { estimate, startedAt: 5, reviewAt: null, mergedAt: 5, liveAt: 5 },
    ])
  })

  it('checks the ranges of the Live issues (FR-25)', () => {
    expect(rangeTally(har())).toEqual({ count: 28, inside: 22, rate: 22 / 28 })
  })

  it('gives the hint of a likely time from the days to Live of the Live issues', () => {
    expect(sizeHint(har(), 6)).toMatchObject({ count: 12, inside: 9, p10: 4, p50: 6, p90: 10 })
    expect(sizeHint(har(), 4)).toEqual({ count: 7, inside: 7, over: 0, p10: 3, p50: 3, p90: 5 })
    // The hint says how many went over their pessimistic time (the Issues board).
    expect(sizeHint(har(), 6)!.over).toBe(3)
    expect(sizeHint(har(), 21)).toBeNull()
  })
})

describe('the effect of an issue on its plan', () => {
  it('gives the points that the range adds to the plan end, after the slack', () => {
    const doc = har()
    expect(planEffect(doc, harId(62))).toEqual({ upTo: 8, critical: true, slack: 0 })
    expect(planEffect(doc, harId(63))).toEqual({ upTo: 5, critical: true, slack: 0 })
    expect(planEffect(doc, harId(64))).toEqual({ upTo: 2, critical: false, slack: 1 })
  })

  it('gives nothing for an issue with no project or no estimate', () => {
    const doc = har()
    expect(planEffect(doc, harId(65))).toBeNull()
    expect(planEffect(doc, harId(67))).toBeNull()
  })

  it('names the actor of each change of state', () => {
    const last = har().history(harId(62)).at(-1)!
    expect(last.actor).toEqual({ kind: ActorKind.Agent, id: 'agent-a' })
  })
})

describe('the story stick over issues (WI-16, FR-16)', () => {
  it('gives the issues of a project as the items of the stick, with a lane for each assignee', () => {
    const stick = issueStick(har(), { project: 'Playwright driver' })
    expect(stick.items).toEqual([
      {
        id: 'HAR-60',
        title: 'The runner, on its own',
        team: 'dokafor',
        state: 'review',
        estimate: { min: 2, median: 3, max: 5 },
        blockers: [],
      },
      {
        id: 'HAR-61',
        title: 'The driver interface',
        team: 'agent-a',
        state: 'review',
        estimate: { min: 3, median: 5, max: 8 },
        blockers: ['HAR-60'],
      },
      {
        id: 'HAR-62',
        title: 'The Playwright driver',
        team: 'agent-a',
        state: 'review',
        estimate: { min: 3, median: 5, max: 13 },
        blockers: ['HAR-61'],
      },
      {
        id: 'HAR-63',
        title: 'The fixtures',
        team: 'dokafor',
        state: 'started',
        estimate: { min: 2, median: 3, max: 8 },
        blockers: ['HAR-62'],
      },
      {
        id: 'HAR-64',
        title: 'The guide of the driver',
        team: NO_ASSIGNEE,
        state: 'todo',
        estimate: { min: 1, median: 2, max: 5 },
        blockers: ['HAR-62'],
      },
    ])
    expect(stick.ids['HAR-62']).toBe(harId(62))
    expect(stick.team).toBe('HAR')
  })

  it('gives the issues of a cycle, and the history and the range check of the team', () => {
    // Cycle 3 has three older Live issues, so its medians are 21 of 24 points, as on the board.
    const stick = issueStick(har(), { cycle: 'Cycle 3' })
    expect(stick.items.map(item => item.id)).toEqual([
      'HAR-41',
      'HAR-51',
      'HAR-52',
      'HAR-55',
      'HAR-59',
    ])
    expect(stick.history.live).toBe(28)
    expect(stick.tally).toEqual({ count: 28, inside: 22, rate: 22 / 28 })
  })

  it('gives no item for a project with no issue', () => {
    expect(issueStick(har(), { project: 'Nothing' }).items).toEqual([])
  })
})
