import { describe, expect, it } from 'vitest'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { StateCategory } from '@kiln/tracker'
import {
  ActorKind,
  estimateInsights,
  liveRecords,
  progressOf,
  stageCounts,
} from '@kiln/tracker-docs'
import { HAR_NOW, harId, harTeam } from '@kiln/tracker-docs/testing'

const engine = yjsEngine({ now: () => 0 })
const har = () => harTeam(engine)
const ana = { actor: { kind: ActorKind.Person, id: 'ana' }, at: HAR_NOW }

/** HAR with the older Live issues HAR-27 to HAR-31 in the project Reporter. */
function withReporter() {
  const doc = har()
  for (const n of [27, 28, 29, 30, 31]) doc.set(harId(n), 'project', 'Reporter', ana)
  return doc
}

// The insights of the estimates (Kiln Tracker WI-23, FR-25 and FR-26): the range check, and the
// days to Live of each likely time, for the team or for one project or cycle.
describe('the insights of the estimates (WI-23)', () => {
  it('gives the range check and the times of each size of the team', () => {
    const insights = estimateInsights(har(), {})
    expect(insights).toMatchObject({ live: 28, inside: 22, rate: 22 / 28 })
    expect(insights.sizes.map(size => size.median)).toEqual([4, 5, 6])
    // Each older Live issue of HAR is Live 2 days after its merge: 4 to 10 days from the start.
    const six = insights.sizes.find(size => size.median === 6)!
    expect(six).toMatchObject({ count: 12, inside: 9, live: { p10: 4, p50: 6, p90: 10 } })
    // 3 of the 12 went over their pessimistic time, and none of the 4-day ones.
    expect(insights.sizes.map(size => size.over)).toEqual([0, 1, 3])
    expect(insights.width).toBe(2)
  })

  it('scopes the times to the Live issues of a project, with the bias of the team', () => {
    const doc = withReporter()
    const insights = estimateInsights(doc, { project: 'Reporter' })
    expect(insights.live).toBe(5)
    expect(insights.sizes.reduce((sum, size) => sum + size.count, 0)).toBe(5)
    expect(insights.bias).toBe(estimateInsights(doc, {}).bias)
    expect(insights.bias).toBeGreaterThan(0)
  })

  it('gives no sizes to a project with no Live issue', () => {
    expect(estimateInsights(har(), { project: 'Playwright driver' })).toMatchObject({
      live: 0,
      inside: 0,
      rate: 0,
      sizes: [],
    })
  })

  it('reads the Live issues of a scope', () => {
    expect(liveRecords(withReporter(), { project: 'Reporter' })).toHaveLength(5)
    expect(liveRecords(har(), { cycle: 'Cycle 3' })).toHaveLength(4)
  })
})

describe('the progress of the projects and the cycles (FR-26)', () => {
  it('gives the done and the remaining medians of each project and cycle', () => {
    const { projects, cycles } = progressOf(har())
    expect(projects).toEqual([
      { name: 'Playwright driver', done: 0, left: 18, issues: 5, unestimated: 0 },
      { name: 'Reporter', done: 0, left: 0, issues: 0, unestimated: 0 },
    ])
    expect(cycles.map(cycle => cycle.name)).toEqual(['Cycle 3', 'Cycle 4', 'Cycle 5'])
    expect(cycles[0]).toMatchObject({ done: 21, left: 0 })
  })
})

describe('the flow of the states (FR-26)', () => {
  it('counts the issues in each stage now', () => {
    const counts = stageCounts(har(), {})
    expect(counts.map(stage => stage.label)).toEqual([
      'Triage',
      'Backlog',
      'Todo',
      'In progress',
      'In review',
      'Merged',
      'In release',
      'Live',
    ])
    expect(counts.find(stage => stage.category === StateCategory.Live)!.count).toBe(28)
    expect(counts.reduce((sum, stage) => sum + stage.count, 0)).toBeGreaterThan(28)
  })
})
