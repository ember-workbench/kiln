// Pull requests move issues (Kiln Tracker FR-15, WI-15): the rule of each move.
import { describe, expect, it } from 'vitest'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { StateCategory } from '@kiln/tracker'
import {
  ActorKind,
  DocRefused,
  moveByPullRequest,
  PullRequestStep,
  TeamDoc,
  workflowWire,
  type Author,
} from '@kiln/tracker-docs'

const engine = yjsEngine({ now: () => 0 })
const ana: Author = { actor: { kind: ActorKind.Person, id: 'ana' }, at: 1000, origin: 'ana' }
const github: Author = {
  actor: { kind: ActorKind.GitHub, id: 'ember-workbench/kiln#40' },
  at: 9000,
  origin: 'kiln:server',
}
const benchdog: Author = { actor: { kind: ActorKind.Benchdog, id: 'kiln' }, at: 2000 }
const ESTIMATE = { min: 3, median: 5, max: 8 }

/** Only GitHub and Benchdog put an issue in release or live. */
const creator = (state: string) => (['in-release', 'live'].includes(state) ? benchdog : ana)

function team(): TeamDoc {
  const doc = new TeamDoc(engine.create())
  doc.createTeam({ name: 'Kiln' }, ana)
  return doc
}

const stateOf = (doc: TeamDoc, id: string) => doc.issue(id)?.state

describe('moveByPullRequest', () => {
  it('moves an issue in progress to In review when its pull request opens', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'Stick edits', state: 'started', estimate: ESTIMATE }, ana)
    expect(moveByPullRequest(doc, id, PullRequestStep.Open, github)?.id).toBe('review')
    expect(stateOf(doc, id)).toBe('review')
    const last = doc.history(id).at(-1)!
    expect([last.from, last.to, last.at, last.actor.kind, last.actor.id]).toEqual([
      'started',
      'review',
      9000,
      ActorKind.GitHub,
      'ember-workbench/kiln#40',
    ])
  })

  it('moves an issue to Done when its pull request merges, from any state before Done', () => {
    for (const state of ['todo', 'started', 'review', 'canceled']) {
      const doc = team()
      const id = doc.createIssue({ title: 'A', state, estimate: ESTIMATE }, creator(state))
      expect(moveByPullRequest(doc, id, PullRequestStep.Merge, github)?.id).toBe('done')
      expect(stateOf(doc, id)).toBe('done')
    }
  })

  it('never moves an issue back, so a second delivery writes no second event', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A', state: 'started', estimate: ESTIMATE }, ana)
    moveByPullRequest(doc, id, PullRequestStep.Merge, github)
    const events = doc.history(id).length
    expect(moveByPullRequest(doc, id, PullRequestStep.Merge, github)).toBeNull()
    expect(moveByPullRequest(doc, id, PullRequestStep.Open, github)).toBeNull()
    expect(doc.history(id)).toHaveLength(events)
    expect(stateOf(doc, id)).toBe('done')
  })

  it('keeps an issue in review, in release, live or canceled when a pull request opens', () => {
    for (const state of ['review', 'in-release', 'live', 'canceled']) {
      const doc = team()
      const id = doc.createIssue({ title: 'A', state, estimate: ESTIMATE }, creator(state))
      expect(moveByPullRequest(doc, id, PullRequestStep.Open, github)).toBeNull()
      expect(stateOf(doc, id)).toBe(state)
    }
  })

  it('keeps an issue in release or live when a pull request merges', () => {
    for (const state of ['in-release', 'live']) {
      const doc = team()
      const id = doc.createIssue({ title: 'A', state, estimate: ESTIMATE }, creator(state))
      expect(moveByPullRequest(doc, id, PullRequestStep.Merge, github)).toBeNull()
    }
  })

  it('finds the state by its category, so a team can name its own states', () => {
    const doc = team()
    doc.doc.map('team').set(
      'workflow',
      workflowWire([
        { id: 'doing', name: 'Doing', category: StateCategory.Started },
        { id: 'qa', name: 'QA', category: StateCategory.Review },
        { id: 'landed', name: 'Landed', category: StateCategory.Done },
      ]),
    )
    const id = doc.createIssue({ title: 'A', state: 'doing', estimate: ESTIMATE }, ana)
    expect(moveByPullRequest(doc, id, PullRequestStep.Open, github)?.name).toBe('QA')
    expect(moveByPullRequest(doc, id, PullRequestStep.Merge, github)?.name).toBe('Landed')
  })

  it('returns null for an issue that the document does not have', () => {
    const doc = team()
    expect(
      moveByPullRequest(doc, '00000000-0000-4000-8000-0000000000ff', PullRequestStep.Open, github),
    ).toBeNull()
  })

  it('refuses a move out of Triage with no full estimate, as for a person', () => {
    const doc = team()
    const id = doc.createIssue({ title: 'A' }, ana)
    expect(() => moveByPullRequest(doc, id, PullRequestStep.Open, github)).toThrow(DocRefused)
    expect(stateOf(doc, id)).toBe('triage')
  })

  it('names the category of each step', () => {
    expect(PullRequestStep.Open.category).toBe(StateCategory.Review)
    expect(PullRequestStep.Merge.category).toBe(StateCategory.Done)
  })
})
