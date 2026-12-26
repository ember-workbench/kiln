import { describe, expect, it } from 'vitest'
import { FakeHost, laddersAnswer, skillsawTree } from '@kiln/host'
import { LaddersCache, ladderOf, loadLadders, type RungFinding } from '@kiln/stacks'
import { pr } from './fixtures.ts'

const graphqlOf = (host: FakeHost) => (query: string, variables: Record<string, unknown>) =>
  host.github.graphql(query, variables, 'joegaudet')

const oid = (n: number) => `${n}`.padStart(40, '0')

/** tree.json with one ladder for each branch, with one rung each. */
function treeOf(...branches: string[]): string {
  const artifacts = Object.fromEntries(
    branches.map(branch => [
      `polish/${branch.replaceAll('/', '-')}`,
      {
        title: `Ladder of ${branch}`,
        branch,
        state: 'open',
        rungs: [
          {
            round: 1,
            date: '2026-12-05',
            author: 'Joe Gaudet (agent)',
            url: 'https://claude.ai/artifact/Round1',
            head: 'abc1234',
            health: [70, 82],
            open: { Important: 1 },
          },
        ],
      },
    ]),
  )
  return JSON.stringify({ title: 'Kiln', owner: 'Joe', groups: [], place: {}, artifacts })
}

describe('ladderOf', () => {
  it('finds the ladder of a branch in the recorded tree.json', () => {
    const ladder = ladderOf(JSON.stringify(skillsawTree()), 'feat/design-skill')

    expect(ladder?.title).toBe('feat: design a machine as one interactive page')
    expect(ladder?.rungs.map(r => [r.round, r.head, r.health])).toEqual([
      [1, 'c70d6f5', [64, 69]],
      [2, '32303eb', [69, 74]],
    ])
    expect(ladder?.rungs[1]?.open).toEqual({ Important: 5, Nit: 9 })
  })

  // The recorded tree has no level: skillsaw writes it with the round from a later release.
  it('reads the review level of a rung when tree.json has one, and none when it has none', () => {
    const tree = JSON.parse(treeOf('feat/a'))
    tree.artifacts['polish/feat-a'].rungs[0].level = 'low'

    expect(ladderOf(JSON.stringify(tree), 'feat/a')?.rungs[0]?.level).toBe('low')
    expect(ladderOf(treeOf('feat/a'), 'feat/a')?.rungs[0]?.level).toBeUndefined()
  })

  it('gives null with no tree.json, no ladder of the branch, or a file that is not a tree', () => {
    expect(ladderOf(null, 'feat/design-skill')).toBeNull()
    expect(ladderOf(JSON.stringify(skillsawTree()), 'main')).toBeNull()
    expect(ladderOf(JSON.stringify({ title: 'No ladders' }), 'main')).toBeNull()
    expect(ladderOf('{ not json', 'main')).toBeNull()
    expect(ladderOf(JSON.stringify({ artifacts: 'bad' }), 'main')).toBeNull()
  })

  it('prefers the open ladder when two ladders have the same branch', () => {
    const tree = JSON.parse(treeOf('wi-3')) as { artifacts: Record<string, unknown> }
    tree.artifacts['polish/wi-3-old'] = {
      title: 'Old',
      branch: 'wi-3',
      state: 'merged',
      rungs: [],
    }
    const text = JSON.stringify({
      ...tree,
      artifacts: { a: tree.artifacts['polish/wi-3-old'], ...tree.artifacts },
    })

    expect(ladderOf(text, 'wi-3')?.title).toBe('Ladder of wi-3')
  })
})

describe('loadLadders', () => {
  const stack = () =>
    [142, 143, 144].map(number =>
      pr({ number, repo: 'joegaudet/kiln', head: `wi-${number}`, headOid: oid(number) }),
    )

  it('reads tree.json at the head of each pull request of a stack with one query (FR-13)', async () => {
    const prs = stack()
    const host = new FakeHost().respond(
      'KilnLadders',
      laddersAnswer({
        [oid(142)]: treeOf('wi-142'),
        [oid(143)]: treeOf('wi-142', 'wi-143'),
        [oid(144)]: treeOf('wi-142', 'wi-143', 'wi-144'),
      }),
    )

    const ladders = await loadLadders(graphqlOf(host), prs, new LaddersCache())

    expect(host.calls.map(c => c.operation)).toEqual(['KilnLadders'])
    expect(host.calls[0]!.variables).toMatchObject({
      o0: 'joegaudet',
      n0: 'kiln',
      e0: `${oid(142)}:docs/tree.json`,
      e2: `${oid(144)}:docs/tree.json`,
    })
    expect(prs.map(p => ladders.get(p.id)?.title)).toEqual([
      'Ladder of wi-142',
      'Ladder of wi-143',
      'Ladder of wi-144',
    ])
  })

  it('gives no ladder and no error for a pull request with no tree.json at its head (FR-13)', async () => {
    const prs = stack()
    const host = new FakeHost().respond(
      'KilnLadders',
      laddersAnswer({ [oid(142)]: treeOf('wi-142') }),
    )

    const ladders = await loadLadders(graphqlOf(host), prs, new LaddersCache())

    expect(prs.map(p => ladders.get(p.id) ?? null).map(l => l?.title ?? null)).toEqual([
      'Ladder of wi-142',
      null,
      null,
    ])
  })

  it('reads tree.json in the folder of the knowledge base of each repo', async () => {
    const host = new FakeHost().respond('KilnLadders', laddersAnswer())

    await loadLadders(graphqlOf(host), stack(), new LaddersCache(), () => 'kb')

    expect(host.calls[0]!.variables.e0).toBe(`${oid(142)}:kb/tree.json`)
  })

  it('gives each branch its ladder when two pull requests have the same head commit (NFR-5)', async () => {
    const fix = pr({ number: 7, head: 'fix', base: 'main', headOid: oid(7) })
    const release = pr({ number: 8, head: 'fix-release', base: 'release', headOid: oid(7) })
    const host = new FakeHost().respond(
      'KilnLadders',
      laddersAnswer({ [oid(7)]: treeOf('fix', 'fix-release') }),
    )
    const cache = new LaddersCache()

    const ladders = await loadLadders(graphqlOf(host), [fix, release], cache)
    const again = await loadLadders(graphqlOf(host), [release, fix], cache)

    expect(host.calls).toHaveLength(1)
    expect(host.calls[0]!.variables).toEqual({
      o0: 'joegaudet',
      n0: 'ember-lattice',
      e0: `${oid(7)}:docs/tree.json`,
    })
    for (const result of [ladders, again]) {
      expect(result.get(fix.id)?.branch).toBe('fix')
      expect(result.get(release.id)?.branch).toBe('fix-release')
    }
  })

  it('reads again when the folder of the knowledge base of a repo changes', async () => {
    const host = new FakeHost().respond('KilnLadders', laddersAnswer())
    const cache = new LaddersCache()

    await loadLadders(graphqlOf(host), stack(), cache)
    await loadLadders(graphqlOf(host), stack(), cache, () => 'kb')

    expect(host.calls).toHaveLength(2)
    expect(host.calls[1]!.variables.e0).toBe(`${oid(142)}:kb/tree.json`)
  })

  it('reads no ladder from a file that GitHub cut', async () => {
    const own = pr({ number: 1, head: 'wi-1', headOid: oid(1) })
    const host = new FakeHost().respond('KilnLadders', () => ({
      data: { p0: { tree: { text: treeOf('wi-1'), isTruncated: true } } },
      rateLimit: null,
    }))

    const ladders = await loadLadders(graphqlOf(host), [own], new LaddersCache())

    expect(ladders.get(own.id)).toBeNull()
  })

  it('reads no fork: its head commit is not in the repo of the base', async () => {
    const fork = pr({ number: 9, isCrossRepository: true, headOid: oid(9) })
    const host = new FakeHost().respond('KilnLadders', laddersAnswer())

    const ladders = await loadLadders(graphqlOf(host), [fork], new LaddersCache())

    expect(host.calls).toEqual([])
    expect(ladders.get(fork.id)).toBeNull()
  })
})

describe('LaddersCache', () => {
  const stack5 = () =>
    [1, 2, 3, 4, 5].map(number => pr({ number, head: `wi-${number}`, headOid: oid(number) }))

  it('reads each head commit one time in a session (NFR-5)', async () => {
    const host = new FakeHost().respond('KilnLadders', laddersAnswer({ [oid(1)]: treeOf('wi-1') }))
    const cache = new LaddersCache()
    const prs = stack5()

    const first = await loadLadders(graphqlOf(host), prs, cache)
    const second = await loadLadders(graphqlOf(host), prs, cache)

    expect(host.calls.map(c => c.operation)).toEqual(['KilnLadders'])
    expect(second).toEqual(first)
    expect(second.size).toBe(5)
    expect(second.get(prs[0]!.id)?.branch).toBe('wi-1')
  })

  it('reads only the new head after a push', async () => {
    const host = new FakeHost().respond('KilnLadders', laddersAnswer())
    const cache = new LaddersCache()
    const prs = stack5()
    await loadLadders(graphqlOf(host), prs, cache)

    const pushed = prs.map(p => (p.number === 3 ? { ...p, headOid: oid(33) } : p))
    await loadLadders(graphqlOf(host), pushed, cache)

    expect(host.calls).toHaveLength(2)
    expect(host.calls[1]!.variables).toEqual({
      o0: 'joegaudet',
      n0: 'ember-lattice',
      e0: `${oid(33)}:docs/tree.json`,
    })
  })

  it('keeps no failed read, so the next view reads again', async () => {
    const host = new FakeHost().respond('KilnLadders', new Error('GitHub is down'))
    const cache = new LaddersCache()

    await expect(loadLadders(graphqlOf(host), stack5(), cache)).rejects.toThrow('GitHub is down')
    host.respond('KilnLadders', laddersAnswer())
    await loadLadders(graphqlOf(host), stack5(), cache)

    expect(host.calls).toHaveLength(2)
  })

  it('forgets the ladders on clear, so the next view reads again', async () => {
    const host = new FakeHost().respond('KilnLadders', laddersAnswer())
    const cache = new LaddersCache()
    await loadLadders(graphqlOf(host), stack5(), cache)

    cache.clear()
    await loadLadders(graphqlOf(host), stack5(), cache)

    expect(host.calls).toHaveLength(2)
  })
})

describe('the findings of a rung (FR-16)', () => {
  const finding = {
    pass: 'code-quality',
    severity: 'Nit',
    id: 'CQ-NAME',
    file: 'src/driver.ts',
    line: 77,
    state: 'fixed',
    finding: 'The timeout 30000 has no name.',
  }

  // A read value is a class instance: compare its fields.
  const plain = (findings: readonly RungFinding[] | undefined) =>
    findings?.map(({ pass, severity, id, file, line, state, finding }) => ({
      pass,
      severity,
      id,
      file,
      line,
      state,
      finding,
    }))

  function treeWith(findings: unknown): string {
    const tree = JSON.parse(treeOf('wi-3')) as {
      artifacts: Record<string, { rungs: Record<string, unknown>[] }>
    }
    if (findings !== undefined) tree.artifacts['polish/wi-3']!.rungs[0]!.findings = findings
    return JSON.stringify(tree)
  }

  it('reads the findings of a rung, with no id and no line when the rung has none (FR-16)', () => {
    const { id: _id, line: _line, ...short } = finding
    const ladder = ladderOf(treeWith([finding, short]), 'wi-3')

    expect(plain(ladder?.rungs[0]?.findings)).toEqual([
      finding,
      { ...short, id: undefined, line: undefined },
    ])
  })

  it('keeps "no findings key" (an older rung) apart from an empty list (FR-16)', () => {
    expect(ladderOf(treeWith(undefined), 'wi-3')?.rungs[0]?.findings).toBeUndefined()
    expect(ladderOf(treeWith([]), 'wi-3')?.rungs[0]?.findings).toEqual([])
  })

  it('drops a bad finding and keeps the rung (FR-16)', () => {
    const ladder = ladderOf(treeWith([finding, { pass: 'code-quality' }]), 'wi-3')

    expect(ladder?.rungs).toHaveLength(1)
    expect(plain(ladder?.rungs[0]?.findings)).toEqual([finding])
  })
})
