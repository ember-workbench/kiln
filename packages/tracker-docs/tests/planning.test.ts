// The tests of projects, initiatives, cycles, triage, the inbox, subscriptions and attachments
// (Kiln Tracker WI-22, FR-23). They run on the Yjs engine of Dovetail (DEC-12).
import { describe, expect, it } from 'vitest'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { DocHandle } from '@dovetail-ts/crdt'
import {
  ActorKind,
  attachments,
  checkUpdate,
  cycleLoad,
  cycles,
  DocProblem,
  DocRefused,
  inbox,
  initiatives,
  ProjectHealth,
  projects,
  ProjectStatus,
  RelationKind,
  subscribed,
  subscribers,
  TeamDoc,
  triageIssues,
  UPDATE_MAX,
  type Author,
} from '@kiln/tracker-docs'
import { harTeam, harId, HAR_NOW } from '@kiln/tracker-docs/testing'

const engine = yjsEngine({ now: () => 0 })
const ana: Author = { actor: { kind: ActorKind.Person, id: 'ana' }, at: 1000, origin: 'ana' }
const bo: Author = { actor: { kind: ActorKind.Person, id: 'bo' }, at: 2000, origin: 'bo' }
const later = (author: Author, at: number): Author => ({ ...author, at })

function team(): TeamDoc {
  const doc = new TeamDoc(engine.create())
  doc.createTeam({ name: 'Kiln' }, ana)
  return doc
}

function updateOf(of: DocHandle, change: (doc: TeamDoc) => void): Uint8Array {
  const copy = engine.load(of.snapshot())
  const before = copy.encodeStateVector()
  change(new TeamDoc(copy))
  return copy.encodeUpdate(before)
}

const problems = (list: { problem: DocProblem }[]) => list.map(p => p.problem)

const refusal = (write: () => unknown) => {
  try {
    write()
  } catch (error) {
    if (error instanceof DocRefused) return error.problems.map(p => p.problem)
    throw error
  }
  return []
}

describe('cycles (FR-23)', () => {
  it('shows that a cycle of 30 points with medians of 34 points is 4 points over', () => {
    const doc = team()
    doc.createCycle({ name: 'Cycle 5', start: '2026-12-07', end: '2026-12-20', capacity: 30 }, ana)
    for (const median of [8, 8, 5, 13]) {
      const id = doc.createIssue(
        { title: `Work of ${median}`, estimate: { min: 1, median, max: 21 } },
        ana,
      )
      doc.set(id, 'cycle', 'Cycle 5', ana)
    }
    expect(cycleLoad(doc, 'Cycle 5')).toMatchObject({
      capacity: 30,
      medians: 34,
      over: 4,
      issues: 4,
      unestimated: 0,
    })
  })

  it('counts an issue with no median as unestimated, and adds no points for it', () => {
    const doc = team()
    doc.createCycle({ name: 'Cycle 5', start: '2026-12-07', end: '2026-12-20', capacity: 30 }, ana)
    const id = doc.createIssue({ title: 'No size yet' }, ana)
    doc.set(id, 'cycle', 'Cycle 5', ana)
    expect(cycleLoad(doc, 'Cycle 5')).toMatchObject({ medians: 0, over: 0, unestimated: 1 })
  })

  it('does not count a canceled issue', () => {
    const doc = team()
    doc.createCycle({ name: 'Cycle 5', start: '2026-12-07', end: '2026-12-20', capacity: 3 }, ana)
    const id = doc.createIssue({ title: 'Dropped', estimate: { min: 3, median: 5, max: 8 } }, ana)
    doc.set(id, 'cycle', 'Cycle 5', ana)
    doc.move(id, 'canceled', ana)
    expect(cycleLoad(doc, 'Cycle 5')).toMatchObject({ medians: 0, over: 0, issues: 0 })
  })

  it('gives no capacity for a cycle name that has no cycle', () => {
    const doc = team()
    expect(cycleLoad(doc, 'Cycle 9')).toMatchObject({ capacity: null, over: 0 })
  })

  it('reads the cycles by start, and refuses an end before the start', () => {
    const doc = team()
    doc.createCycle({ name: 'Cycle 2', start: '2026-12-21', end: '2027-01-03', capacity: 24 }, ana)
    doc.createCycle(
      { name: 'Cycle 1', start: '2026-12-07', end: '2026-12-20', capacity: null },
      ana,
    )
    expect(cycles(doc).map(c => c.name)).toEqual(['Cycle 1', 'Cycle 2'])
    expect(
      refusal(() =>
        doc.createCycle(
          { name: 'Cycle 3', start: '2027-01-10', end: '2027-01-04', capacity: 24 },
          ana,
        ),
      ),
    ).toContain(DocProblem.BadValue)
  })

  it('gives the HAR cycles of the Issues board: medians 18 of 24 and 21 of 24 points', () => {
    const doc = harTeam(engine)
    expect(cycleLoad(doc, 'Cycle 4')).toMatchObject({ medians: 18, capacity: 24 })
    expect(cycleLoad(doc, 'Cycle 3')).toMatchObject({ medians: 21, capacity: 24 })
  })
})

describe('projects and initiatives (FR-23)', () => {
  it('gives a project its lead, status, initiative, milestones and updates', () => {
    const doc = team()
    const initiative = doc.createInitiative({ name: 'Browsers' }, ana)
    const id = doc.createProject({ name: 'Playwright driver', lead: 'ana', initiative }, ana)
    doc.setProject(id, 'status', ProjectStatus.Started.value, bo)
    const milestone = doc.saveMilestone(id, { name: 'Chromium', target: '2026-12-18' }, ana)
    doc.postUpdate(id, { health: ProjectHealth.AtRisk, body: 'WebKit waits.' }, later(bo, 5000))
    const [project] = projects(doc)
    expect(project).toMatchObject({
      id,
      name: 'Playwright driver',
      lead: 'ana',
      status: ProjectStatus.Started,
      initiative,
    })
    expect(project!.milestones).toEqual([
      { id: milestone, name: 'Chromium', target: '2026-12-18', by: 'ana', at: 1000 },
    ])
    expect(project!.updates).toMatchObject([
      { health: ProjectHealth.AtRisk, body: 'WebKit waits.', by: 'bo', at: 5000 },
    ])
    expect(initiatives(doc)).toMatchObject([{ id: initiative, name: 'Browsers' }])
  })

  it('keeps the name of a project: the issues point at it by name', () => {
    const doc = team()
    const id = doc.createProject({ name: 'Playwright driver' }, ana)
    const update = updateOf(doc.doc, d => d.doc.map('projects').set(`${id}/name`, 'Other'))
    expect(problems(checkUpdate(doc.doc, update, ana.actor))).toEqual([DocProblem.Fixed])
  })

  it('refuses a status that is not a project status, and a lead that is not text', () => {
    const doc = team()
    const id = doc.createProject({ name: 'P' }, ana)
    expect(refusal(() => doc.setProject(id, 'status', 'later', ana))).toEqual([DocProblem.BadValue])
    expect(refusal(() => doc.setProject(id, 'lead', 7, ana))).toEqual([DocProblem.BadValue])
  })

  it('lets only the author change or delete a project update, and limits its length', () => {
    const doc = team()
    const id = doc.createProject({ name: 'P' }, ana)
    const post = doc.postUpdate(id, { health: ProjectHealth.OnTrack, body: 'Fine.' }, ana)
    const update = updateOf(doc.doc, d => d.doc.map('updates').delete(`${id}/${post}`))
    expect(problems(checkUpdate(doc.doc, update, bo.actor))).toEqual([DocProblem.NotYou])
    expect(checkUpdate(doc.doc, update, ana.actor)).toEqual([])
    expect(
      refusal(() =>
        doc.postUpdate(
          id,
          { health: ProjectHealth.OnTrack, body: 'x'.repeat(UPDATE_MAX + 1) },
          ana,
        ),
      ),
    ).toEqual([DocProblem.BadValue])
  })

  it('refuses a milestone of a project that is not an ID', () => {
    const doc = team()
    const update = updateOf(doc.doc, d =>
      d.doc.map('milestones').set(`Playwright/${harId(1)}`, {
        name: 'M',
        target: null,
        by: 'ana',
        at: 1,
      }),
    )
    expect(problems(checkUpdate(doc.doc, update, ana.actor))).toEqual([DocProblem.NotAnId])
  })

  it('ties a project to its repos (FR-23)', () => {
    const doc = team()
    const kiln = doc.createProject({ name: 'Kiln', repos: ['joegaudet/kiln'] }, ana)
    doc.createProject({ name: 'Reporter' }, ana)
    const reposOf = () => Object.fromEntries(projects(doc).map(p => [p.name, p.repos]))
    expect(reposOf()).toEqual({ Kiln: ['joegaudet/kiln'], Reporter: [] })

    doc.setProject(kiln, 'repos', ['joegaudet/kiln', 'acme/kiln.site'], bo)
    expect(reposOf()['Kiln']).toEqual(['joegaudet/kiln', 'acme/kiln.site'])
    for (const bad of [['kiln'], ['https://github.com/joegaudet/kiln'], 'joegaudet/kiln', [7]])
      expect(refusal(() => doc.setProject(kiln, 'repos', bad, ana))).toEqual([DocProblem.BadValue])
    // Each repo of a project is there one time.
    expect(refusal(() => doc.setProject(kiln, 'repos', ['a/b', 'a/b'], ana))).toEqual([
      DocProblem.BadValue,
    ])
  })

  it('puts an issue in a milestone of its project', () => {
    const doc = team()
    const project = doc.createProject({ name: 'P' }, ana)
    const milestone = doc.saveMilestone(project, { name: 'M', target: null }, ana)
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.set(id, 'milestone', milestone, ana)
    expect(doc.issue(id)?.milestone).toBe(milestone)
    expect(refusal(() => doc.set(id, 'milestone', 'M', ana))).toEqual([DocProblem.BadValue])
  })
})

describe('triage (FR-23)', () => {
  it('lists the issues in Triage, the newest first', () => {
    const doc = team()
    doc.createIssue({ title: 'Old' }, ana)
    doc.createIssue({ title: 'New' }, later(ana, 9000))
    doc.createIssue(
      { title: 'Planned', state: 'backlog', estimate: { min: 1, median: 2, max: 3 } },
      ana,
    )
    expect(triageIssues(doc).map(row => row.title)).toEqual(['New', 'Old'])
  })

  it('takes an issue to Backlog with no estimate', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.move(id, 'backlog', bo)
    expect(doc.issue(id)).toMatchObject({ state: 'backlog', estimate: { median: null } })
    expect(doc.history(id).map(c => c.to)).toEqual(['backlog'])
  })

  it('declines an issue to Canceled with no estimate', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.move(id, 'canceled', bo)
    expect(doc.issue(id)?.state).toBe('canceled')
  })

  it('marks a duplicate: the relation and the move to Canceled', () => {
    const doc = team()
    const a = doc.createIssue({ title: 'A' }, ana)
    const b = doc.createIssue({ title: 'B' }, ana)
    doc.markDuplicate(a, b, bo)
    expect(doc.issue(a)?.state).toBe('canceled')
    expect(doc.relations(a)).toMatchObject([{ from: a, kind: RelationKind.Duplicate, to: b }])
  })
})

describe('subscriptions, attachments and the inbox (FR-23)', () => {
  it('subscribes the author, the assignee and each person who subscribes', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    doc.set(id, 'assignee', 'cy', ana)
    doc.subscribe(id, bo)
    expect(subscribers(doc, id)).toEqual(['ana', 'bo', 'cy'])
    doc.unsubscribe(id, bo)
    expect(subscribers(doc, id)).toEqual(['ana', 'cy'])
  })

  it('tells an explicit subscription from a follow as the author or the assignee', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    expect(subscribed(doc, id, 'ana')).toBe(false)
    doc.subscribe(id, bo)
    expect(subscribed(doc, id, 'bo')).toBe(true)
    doc.unsubscribe(id, bo)
    expect(subscribed(doc, id, 'bo')).toBe(false)
  })

  it('refuses a subscription in the name of another person', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    const update = updateOf(doc.doc, d => d.subscribe(id, bo))
    expect(problems(checkUpdate(doc.doc, update, ana.actor))).toEqual([DocProblem.NotYou])
  })

  it('attaches https links only, and lets only the author remove one', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    const link = doc.attach(id, { title: 'Trace', url: 'https://example.com/trace' }, ana)
    expect(attachments(doc, id)).toEqual([
      { id: link, title: 'Trace', url: 'https://example.com/trace', by: 'ana', at: 1000 },
    ])
    expect(refusal(() => doc.attach(id, { title: 'X', url: 'http://example.com' }, ana))).toEqual([
      DocProblem.BadValue,
    ])
    expect(refusal(() => doc.detach(id, link, bo))).toEqual([DocProblem.NotYou])
    doc.detach(id, link, ana)
    expect(attachments(doc, id)).toEqual([])
  })

  it('gives each person the moves of others on the issues that the person follows', () => {
    const doc = team()
    const followed = doc.createIssue({ title: 'Mine' }, ana)
    const other = doc.createIssue({ title: 'Not mine' }, bo)
    doc.move(followed, 'canceled', later(bo, 5000))
    doc.move(other, 'canceled', later(bo, 6000))
    doc.move(followed, 'triage', later(ana, 7000))
    expect(inbox(doc, 'ana', 8000)).toMatchObject([
      { issue: followed, to: 'canceled', actor: { id: 'bo' }, at: 5000, unread: true },
    ])
    doc.markRead(later(ana, 5000))
    expect(inbox(doc, 'ana', 8000)).toMatchObject([{ unread: false }])
  })

  it('refuses a read mark in the name of another person', () => {
    const doc = team()
    const update = updateOf(doc.doc, d => d.markRead(bo))
    expect(problems(checkUpdate(doc.doc, update, ana.actor))).toEqual([DocProblem.NotYou])
  })

  it('gives the moves of GitHub and Benchdog on the HAR issues of the person', () => {
    const doc = harTeam(engine)
    const items = inbox(doc, 'joegaudet', HAR_NOW)
    expect(items.length).toBeGreaterThan(0)
    expect(items.every(item => item.actor.id !== 'joegaudet')).toBe(true)
    expect(items[0]!.at).toBeLessThanOrEqual(HAR_NOW)
    expect(items.every(item => item.at >= HAR_NOW - 14 * 86_400_000)).toBe(true)
  })
})
