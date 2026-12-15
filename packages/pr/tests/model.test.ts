import { describe, expect, it } from 'vitest'
import { StatusState } from '@kiln/github'
import { prNode } from '@kiln/host'
import { fromPrNode, polishRoundOf, timelineOf, TimelineKind } from '@kiln/pr'

describe('fromPrNode (FR-9)', () => {
  it('gives the pull request of the list, so the header has the same four signals', () => {
    const frame = fromPrNode(prNode(226), 'joegaudet')

    expect(frame.pr).toMatchObject({
      repo: 'joegaudet/ember-lattice',
      number: 226,
      title: 'Port the virtualizer test file',
      base: 'virtual/package',
      head: 'virtual/port-tests',
      stack: { number: 12, size: 4, position: 2, base: 'main' },
      checks: StatusState.Success,
    })
    expect(frame.owner).toBe('joegaudet')
    expect(frame.name).toBe('ember-lattice')
    expect(frame.viewer).toBe('joegaudet')
    expect(frame.labels).toEqual([{ name: 'virtual', color: '0e8a16' }])
    expect(frame.assignees).toEqual(['joegaudet'])
  })

  it('gives the stack rail top first, from the entries of the stack', () => {
    const frame = fromPrNode(prNode(226), 'joegaudet')

    expect(frame.rail.map(entry => [entry.position, entry.number])).toEqual([
      [4, 231],
      [3, 229],
      [2, 226],
      [1, 224],
    ])
    expect(frame.positionText).toBe('2 of 4 in stack #12')
  })

  it('gives the counts of the tabs', () => {
    const frame = fromPrNode(prNode(226), 'joegaudet')

    expect(frame.counts).toEqual({ conversation: 2, commits: 4, checks: 4, files: 7 })
  })

  it('gives the commit of the last review of the viewer, or null', () => {
    expect(fromPrNode(prNode(226), 'joegaudet').reviewedOid).toBe('c2aaaaa'.padEnd(40, '0'))
    expect(fromPrNode(prNode(226), 'octo-reviewer').reviewedOid).toBeNull()
  })
})

describe('the timeline (FR-10)', () => {
  it('says "Restacked onto #224" for a force push that keeps the head commit on a new base', () => {
    const items = timelineOf(prNode(226), new Map([['virtual/package', 224]]))
    const restack = items.find(item => item.kind === TimelineKind.Restack)

    expect(restack).toMatchObject({
      text: 'Restacked onto #224',
      at: '2026-12-03T09:10:00Z',
      actor: 'joegaudet',
    })
  })

  it('says "Force-pushed" for a force push that changes the head commit', () => {
    const node = prNode(226)
    const push = node.timelineItems.nodes.find(n => n.__typename === 'HeadRefForcePushedEvent')!
    if (push.__typename !== 'HeadRefForcePushedEvent') throw new Error('no push')
    push.afterCommit = { ...push.afterCommit!, messageHeadline: 'Port the measure tests again' }

    const items = timelineOf(node, new Map([['virtual/package', 224]]))

    expect(items.find(item => item.kind === TimelineKind.ForcePush)?.text).toBe(
      'Force-pushed o2aaaaa to c2aaaaa',
    )
  })

  it('names the base branch when no pull request has it as its head', () => {
    const items = timelineOf(prNode(226), new Map())

    expect(items.find(item => item.kind === TimelineKind.Restack)?.text).toBe(
      'Restacked onto virtual/package',
    )
  })

  it('gives a text for each kind, in the order of GitHub', () => {
    const items = timelineOf(prNode(226), new Map([['virtual/package', 224]]))

    expect(items.map(item => item.text)).toEqual([
      'Port the virtualizer tests',
      'Port the measure tests',
      'Requested a review from octo-reviewer',
      'Restacked onto #224',
      'Commented',
      'Fix the scroll offset test',
      'Port the range extractor tests',
      'Commented',
    ])
    expect(items[4]).toMatchObject({
      kind: TimelineKind.Review,
      actor: 'joegaudet',
      html: expect.stringContaining('jsdom'),
    })
  })
})

// Board Main: the timeline of #229 has its failed check after the push.
describe('the failed checks in the timeline', () => {
  it('adds a check item for each failed check run of the head, in the order of time', () => {
    const frame = fromPrNode(prNode(229), 'joegaudet')

    expect(frame.timeline.map(item => [item.kind, item.text, item.short])).toEqual([
      [TimelineKind.Commit, 'Measure rows with ResizeObserver', '2290000'],
      [TimelineKind.Check, 'test (chrome)', '2290000'],
    ])
    expect(frame.timeline[1]).toMatchObject({ at: '2026-12-04T08:02:00Z', actor: null })
    expect(frame.counts.conversation).toBe(1)
  })

  it('adds one item for the head commit when more checks fail, and counts it one time', () => {
    const node = prNode(229)
    const contexts = node.statusCheckRollup!.contexts.nodes
    const failed = contexts[0]!
    if (failed.__typename !== 'CheckRun') throw new Error('#229 starts with its failed check run')
    contexts.push(
      { ...failed, name: 'test (firefox)', completedAt: '2026-12-04T08:05:00Z' },
      {
        __typename: 'StatusContext',
        context: 'ci/deploy-preview',
        state: 'ERROR',
        description: 'The preview did not build',
        targetUrl: null,
        createdAt: '2026-12-04T08:03:00Z',
      },
    )

    const frame = fromPrNode(node, 'joegaudet')

    expect(frame.timeline.map(item => [item.kind, item.text, item.short])).toEqual([
      [TimelineKind.Commit, 'Measure rows with ResizeObserver', '2290000'],
      [TimelineKind.Check, '3 checks', '2290000'],
    ])
    expect(frame.timeline[1]).toMatchObject({ at: '2026-12-04T08:05:00Z' })
    expect(frame.counts.conversation).toBe(1)
  })

  it('adds an item for a failed status context', () => {
    const node = prNode(224)
    node.statusCheckRollup!.contexts.nodes.push({
      __typename: 'StatusContext',
      context: 'ci/deploy-preview',
      state: 'FAILURE',
      description: null,
      targetUrl: null,
      createdAt: '2026-12-04T08:03:00Z',
    })

    const frame = fromPrNode(node, 'joegaudet')

    expect(
      frame.timeline.filter(item => item.kind === TimelineKind.Check).map(item => item.text),
    ).toEqual(['ci/deploy-preview'])
  })

  it('adds no check item when each check passes', () => {
    const frame = fromPrNode(prNode(224), 'joegaudet')

    expect(frame.timeline.some(item => item.kind === TimelineKind.Check)).toBe(false)
  })
})

describe('the marker review of a polish round (FR-16)', () => {
  // The marker of skillsaw polishMarker: each < and > of the JSON is an escape.
  const marker = '<!-- skillsaw:polish {"round":2,"report":"quality/2026-12-05-a\\u003cb"} -->'

  it('reads the round of the marker in the body of a review (FR-16)', () => {
    expect(polishRoundOf(`### Round 2\n\nText\n\n${marker}`)).toBe(2)
  })

  it('gives null for a body with no marker, or a marker that is not valid (FR-16)', () => {
    expect(polishRoundOf('A review')).toBeNull()
    expect(polishRoundOf('<!-- skillsaw:polish {round: 2} -->')).toBeNull()
    expect(polishRoundOf('<!-- skillsaw:polish {"round":"2"} -->')).toBeNull()
  })

  it('gives the round to the review item of the timeline (FR-16)', () => {
    const node = prNode(226)
    const review = node.timelineItems.nodes.find(n => n.__typename === 'PullRequestReview')!
    if (review.__typename !== 'PullRequestReview') throw new Error('no review')
    review.body = `Round 2\n\n${marker}`

    const items = timelineOf(node, new Map())

    expect(items.find(item => item.kind === TimelineKind.Review)?.round).toBe(2)
  })

  it('gives no round to a review with no marker (FR-16)', () => {
    const items = timelineOf(prNode(226), new Map())

    expect(items.find(item => item.kind === TimelineKind.Review)?.round).toBeUndefined()
  })
})
