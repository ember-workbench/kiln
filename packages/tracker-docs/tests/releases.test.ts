// Rollouts move issues, and Benchdog files OPS issues (Kiln Tracker FR-19, FR-20, WI-18).
import { describe, expect, it } from 'vitest'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { CycleEventKind, StateCategory } from '@kiln/tracker'
import {
  ActorKind,
  fileOpsIssue,
  liveRecords,
  moveFlagIssues,
  OpsKind,
  Priority,
  ReleaseStep,
  releaseStepOf,
  TeamDoc,
  type Author,
} from '@kiln/tracker-docs'

const engine = yjsEngine({ now: () => 0 })
const HOUR = 3_600_000
const ana: Author = { actor: { kind: ActorKind.Person, id: 'ana' }, at: 1000, origin: 'ana' }
const github = (at: number): Author => ({
  actor: { kind: ActorKind.GitHub, id: 'ember-workbench/kiln#40' },
  at,
})
const benchdog = (at: number): Author => ({
  actor: { kind: ActorKind.Benchdog, id: 'benchdog' },
  at,
})
const ESTIMATE = { min: 3, median: 5, max: 8 }
const FLAG = 'tracker.story-stick'

function team(): TeamDoc {
  const doc = new TeamDoc(engine.create())
  doc.createTeam({ name: 'Kiln' }, ana)
  return doc
}

/** An issue of the flag, merged at `mergedAt`. */
function merged(doc: TeamDoc, title: string, mergedAt: number, flag = FLAG): string {
  const id = doc.createIssue({ title, state: 'todo', estimate: ESTIMATE }, ana)
  doc.set(id, 'flag', flag, ana)
  doc.move(id, 'started', { ...ana, at: mergedAt - HOUR })
  doc.move(id, 'done', github(mergedAt))
  return id
}

const stateOf = (doc: TeamDoc, id: string) => doc.issue(id)?.state

describe('releaseStepOf', () => {
  it('gives In release for a step over 0%, and Live for Completed', () => {
    const at = 5
    expect(releaseStepOf({ kind: CycleEventKind.Step, at, exposure: 0.05 })).toBe(
      ReleaseStep.Release,
    )
    expect(releaseStepOf({ kind: CycleEventKind.Completed, at })).toBe(ReleaseStep.Live)
  })

  it('gives no step for a step to 0%, a halt, a kill or a removal', () => {
    for (const event of [
      { kind: CycleEventKind.Step, at: 5, exposure: 0 },
      { kind: CycleEventKind.Halted, at: 5, exposure: 0 },
      { kind: CycleEventKind.Killed, at: 5, exposure: 0 },
      { kind: CycleEventKind.Removed, at: 5 },
    ])
      expect(releaseStepOf(event)).toBeNull()
  })
})

describe('moveFlagIssues', () => {
  it('moves the merged issues of the flag to In release at the first rollout step', () => {
    const doc = team()
    const a = merged(doc, 'Stick edits', 2000)
    const b = merged(doc, 'Stick lanes', 2500)
    const other = merged(doc, 'Another flag', 2500, 'tracker.issues')
    expect(moveFlagIssues(doc, FLAG, ReleaseStep.Release, benchdog(3000))).toEqual([a, b])
    expect([stateOf(doc, a), stateOf(doc, b), stateOf(doc, other)]).toEqual([
      'in-release',
      'in-release',
      'done',
    ])
    const last = doc.history(a).at(-1)!
    expect([last.to, last.at, last.actor.kind]).toEqual(['in-release', 3000, ActorKind.Benchdog])
  })

  it('never moves an issue to a time before its merge, when the step came first', () => {
    const doc = team()
    const id = merged(doc, 'Merged at 25%', 5000)
    moveFlagIssues(doc, FLAG, ReleaseStep.Release, benchdog(3000))
    expect(doc.history(id).find(change => change.to === 'in-release')?.at).toBe(5000)
  })

  it('does not move an issue of the flag that has not merged', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'Not yet', state: 'review', estimate: ESTIMATE }, ana)
    doc.set(id, 'flag', FLAG, ana)
    expect(moveFlagIssues(doc, FLAG, ReleaseStep.Release, benchdog(3000))).toEqual([])
    expect(stateOf(doc, id)).toBe('review')
  })

  it('moves to Live from In release, or from Done when the release step did not come', () => {
    const doc = team()
    const a = merged(doc, 'In release', 2000)
    moveFlagIssues(doc, FLAG, ReleaseStep.Release, benchdog(3000))
    const b = merged(doc, 'Merged after the first step', 4000)
    expect(moveFlagIssues(doc, FLAG, ReleaseStep.Live, benchdog(9000))).toEqual([a, b])
    expect([stateOf(doc, a), stateOf(doc, b)]).toEqual(['live', 'live'])
  })

  it('writes nothing when the same event comes again: a move only goes forward', () => {
    const doc = team()
    merged(doc, 'Stick edits', 2000)
    moveFlagIssues(doc, FLAG, ReleaseStep.Live, benchdog(9000))
    const events = doc.history().length
    expect(moveFlagIssues(doc, FLAG, ReleaseStep.Live, benchdog(9100))).toEqual([])
    expect(moveFlagIssues(doc, FLAG, ReleaseStep.Release, benchdog(9200))).toEqual([])
    expect(doc.history()).toHaveLength(events)
  })

  it('counts the ship time from the merge to Live, with the halt in it (FR-20)', () => {
    const doc = team()
    const id = merged(doc, 'KLN-7', 10 * HOUR)
    // Released at 5%, halted at 25%: the halt moves no issue. Then 5% again, 100%, and 24 hours.
    moveFlagIssues(doc, FLAG, ReleaseStep.Release, benchdog(12 * HOUR))
    expect(stateOf(doc, id)).toBe('in-release')
    moveFlagIssues(doc, FLAG, ReleaseStep.Release, benchdog(40 * HOUR))
    moveFlagIssues(doc, FLAG, ReleaseStep.Live, benchdog(80 * HOUR))
    const [record] = liveRecords(doc)
    // The build time is from the start to the merge, and the ship time from the merge to Live.
    expect(record!.mergedAt - record!.startedAt).toBe(HOUR)
    expect(record!.liveAt - record!.mergedAt).toBe(70 * HOUR)
  })
})

describe('fileOpsIssue', () => {
  const halt = (seq: number, reason = 'client errors 2.6%') => ({
    kind: OpsKind.Halted,
    flag: 'fixtures.v2',
    title: `The rollout of fixtures.v2 halted: ${reason}`,
    dedupe: `benchdog/production/${seq}`,
  })

  it('files a halt in Triage with the priority Urgent, the flag and the label', async () => {
    const doc = new TeamDoc(engine.create())
    const { id, filed } = await fileOpsIssue(doc, halt(7), benchdog(5000))
    expect(filed).toBe(true)
    const issue = doc.issue(id)!
    expect([issue.title, issue.state, issue.priority, issue.flag, issue.labels]).toEqual([
      'The rollout of fixtures.v2 halted: client errors 2.6%',
      'triage',
      Priority.Urgent,
      'fixtures.v2',
      ['rollout-halted'],
    ])
    expect([issue.createdBy, issue.createdAt]).toEqual(['benchdog', 5000])
  })

  it('makes the team Operations in an empty room', async () => {
    const doc = new TeamDoc(engine.create())
    await fileOpsIssue(doc, halt(7), benchdog(5000))
    expect(doc.team().name).toBe('Operations')
  })

  it('files one issue for one entry, also when Benchdog sends the entry again', async () => {
    const doc = team()
    const first = await fileOpsIssue(doc, halt(7), benchdog(5000))
    const again = await fileOpsIssue(doc, halt(7), benchdog(6000))
    expect(again).toEqual({ id: first.id, filed: false })
    expect(doc.issues().issues).toHaveLength(1)
  })

  it('files no second issue for a second breach while the first is open', async () => {
    const doc = team()
    const first = await fileOpsIssue(doc, halt(7), benchdog(5000))
    expect(await fileOpsIssue(doc, halt(9, 'flake rate 3.1%'), benchdog(6000))).toEqual({
      id: first.id,
      filed: false,
    })
    expect(doc.issues().issues).toHaveLength(1)
  })

  it('files a new issue for a halt after the first issue is closed', async () => {
    const doc = team()
    const first = await fileOpsIssue(doc, halt(7), benchdog(5000))
    doc.set(first.id, 'estimate', ESTIMATE, ana)
    doc.move(first.id, 'canceled', ana)
    const next = await fileOpsIssue(doc, halt(9), benchdog(6000))
    expect(next.filed).toBe(true)
    expect(next.id).not.toBe(first.id)
  })

  it('files a stale flag in the Backlog with 1 point', async () => {
    const doc = team()
    const { id } = await fileOpsIssue(
      doc,
      {
        kind: OpsKind.Stale,
        flag: 'reporter.html',
        title: 'Remove the flag reporter.html',
        dedupe: 'stale/benchdog/reporter.html',
      },
      benchdog(5000),
    )
    const issue = doc.issue(id)!
    expect([issue.state, issue.estimate, issue.labels]).toEqual([
      'backlog',
      { min: 1, median: 1, max: 1 },
      ['stale-flag'],
    ])
    expect(OpsKind.Stale.state).toBe('backlog')
    expect(StateCategory.Backlog.finished).toBe(false)
  })
})
