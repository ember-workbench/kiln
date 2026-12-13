import { describe, expect, it } from 'vitest'
import { FakeHost, prAnswer, prNode } from '@kiln/host'
import { fromPrNode, loadSinceReview, patchId, sinceReview } from '@kiln/pr'

const oid = (seed: string) => seed.padEnd(40, '0')

describe('sinceReview (FR-11, DEC-21)', () => {
  it('gives the commits after the reviewed commit, when the pull request still has it', () => {
    const frame = fromPrNode(prNode(226), 'joegaudet')

    expect(sinceReview(frame)).toEqual({ state: 'known', oids: [oid('c3bbbbb'), oid('c4bbbbb')] })
  })

  it('gives none when the viewer did not review', () => {
    expect(sinceReview(fromPrNode(prNode(226), 'octo-reviewer'))).toEqual({ state: 'none' })
  })

  it('needs the patch IDs when a force push took the reviewed commit out', () => {
    const node = prNode(226)
    node.latestReviews.nodes[0]!.commit = { oid: oid('o2aaaaa') }

    expect(sinceReview(fromPrNode(node, 'joegaudet'))).toEqual({
      state: 'patch-ids',
      reviewed: oid('o2aaaaa'),
    })
  })
})

describe('patchId', () => {
  it('is the same for a patch at other lines and with other spaces, as git patch-id', async () => {
    const a = await patchId([{ filename: 'a.ts', patch: '@@ -1,2 +1,3 @@\n x\n+y = 1\n z' }])
    const b = await patchId([{ filename: 'a.ts', patch: '@@ -10,2 +10,3 @@ fn\n x\n+y  =  1\n z' }])
    const c = await patchId([{ filename: 'a.ts', patch: '@@ -1,2 +1,3 @@\n x\n+y = 2\n z' }])

    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })

  it('counts a file with no patch by its name and its status', async () => {
    expect(await patchId([{ filename: 'a.png', status: 'added' }])).not.toBe(
      await patchId([{ filename: 'a.png', status: 'removed' }]),
    )
  })
})

describe('loadSinceReview', () => {
  it('leaves out the commits that a restack copied, from the patch IDs (DEC-21)', async () => {
    const node = prNode(226)
    node.latestReviews.nodes[0]!.commit = { oid: oid('o2aaaaa') }
    const frame = fromPrNode(node, 'joegaudet')
    const patch = (text: string) => ({
      data: { sha: 'x', files: [{ filename: 'a.ts', patch: text }] },
    })
    const host = new FakeHost().respond('KilnPr', prAnswer()).respond('KilnPrHistory', {
      data: {
        repository: {
          object: {
            history: {
              nodes: [{ oid: oid('o2aaaaa') }, { oid: oid('o1aaaaa') }, { oid: oid('m0') }],
            },
          },
        },
      },
      rateLimit: null,
    })
    for (const [seed, text] of [
      ['o1aaaaa', '+one'],
      ['o2aaaaa', '+two'],
      ['m0', '+base'],
      ['c1aaaaa', '+one'],
      ['c2aaaaa', '+two'],
      ['c3bbbbb', '+three'],
      ['c4bbbbb', '+four'],
    ] as const)
      host.respond(
        `GET /repos/ember-workbench/ember-lattice/commits/${oid(seed)}`,
        () => patch(`@@ -1 +1 @@\n${text}`) as never,
      )

    const since = await loadSinceReview(
      (query, variables) => host.github.graphql(query, variables, 'joegaudet'),
      (method, path, options) => host.github.rest(method, path, options, 'joegaudet'),
      frame,
    )

    expect(since).toEqual([oid('c3bbbbb'), oid('c4bbbbb')])
    const history = host.calls.find(call => call.operation === 'KilnPrHistory')!
    expect(history.variables).toEqual({
      owner: 'joegaudet',
      name: 'ember-lattice',
      oid: oid('o2aaaaa'),
      first: 14,
    })
  })
})
