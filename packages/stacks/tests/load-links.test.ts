import { describe, expect, it } from 'vitest'
import { FakeHost, latticeLinks, linksAnswer } from '@kiln/host'
import { LINKS_MAX_AGE_MS, LinksCache, loadLinks } from '@kiln/stacks'

const graphqlOf = (host: FakeHost) => (query: string, variables: Record<string, unknown>) =>
  host.github.graphql(query, variables, 'joegaudet')

describe('loadLinks', () => {
  it('reads the knowledge base of each repo with one query (NFR-6)', async () => {
    const host = new FakeHost().respond('KilnLinks', linksAnswer())

    const links = await loadLinks(graphqlOf(host), ['joegaudet/ember-lattice', 'joegaudet/kiln'])

    expect(host.calls.map(c => c.operation)).toEqual(['KilnLinks'])
    expect(host.calls[0]!.variables).toMatchObject({
      o0: 'joegaudet',
      n0: 'ember-lattice',
      l0: 'HEAD:docs/links.json',
      o1: 'joegaudet',
      n1: 'kiln',
    })
    const lattice = links.get('joegaudet/ember-lattice')!
    expect(lattice.state).toBe('ok')
    if (lattice.state !== 'ok') return
    expect(lattice.docs.folder).toBe('docs')
    expect(lattice.docs.links.issues['LAT-42']).toEqual(['prd/2026-12-01-lattice-plan#WI-8'])
    expect(lattice.docs.published['prd/2026-12-01-lattice-plan']).toBe(
      'https://claude.ai/artifact/LatticePlan',
    )
    expect(lattice.docs.pagesUrl).toBe('https://ember-workbench.dev/ember-lattice/')
    expect(links.get('joegaudet/kiln')).toEqual({ state: 'none' })
  })

  it('reads the folder that the config gives with a second query, for those repos only', async () => {
    const host = new FakeHost().respond(
      'KilnLinks',
      linksAnswer({
        'joegaudet/meridian': {
          '.skillsaw/config.json': JSON.stringify({ docs: { tree: 'kb' } }),
          'kb/links.json': JSON.stringify(latticeLinks()),
        },
      }),
    )

    const links = await loadLinks(graphqlOf(host), [
      'joegaudet/ember-lattice',
      'joegaudet/meridian',
    ])

    expect(host.calls.map(c => c.variables.l0)).toEqual([
      'HEAD:docs/links.json',
      'HEAD:kb/links.json',
    ])
    expect(host.calls[1]!.variables.n0).toBe('meridian')
    expect(host.calls[1]!.variables.n1).toBeUndefined()
    const meridian = links.get('joegaudet/meridian')!
    expect(meridian.state === 'ok' && meridian.docs.folder).toBe('kb')
    expect(links.get('joegaudet/ember-lattice')!.state).toBe('ok')
  })

  it('reports a links.json of another version, a file too large and a failed read', async () => {
    const host = new FakeHost().respond(
      'KilnLinks',
      linksAnswer({
        'o/v3': { 'docs/links.json': JSON.stringify({ ...latticeLinks(), version: 4 }) },
      }),
    )
    const big = new FakeHost().respond('KilnLinks', () => ({
      data: { r0: { config: null, links: { text: '{', isTruncated: true }, tree: null } },
      rateLimit: null,
    }))
    const failed = new FakeHost().respond('KilnLinks', new Error('GitHub is down.'))

    expect((await loadLinks(graphqlOf(host), ['o/v3'])).get('o/v3')).toEqual({
      state: 'error',
      message: 'links.json has the version 4. Kiln reads the versions 1, 2, 3.',
    })
    expect((await loadLinks(graphqlOf(big), ['o/big'])).get('o/big')).toEqual({
      state: 'error',
      message: 'links.json is too large to read.',
    })
    expect((await loadLinks(graphqlOf(failed), ['o/a', 'o/b'])).get('o/b')).toEqual({
      state: 'error',
      message: 'GitHub is down.',
    })
  })

  it('says so for a repo that GitHub did not give', async () => {
    const host = new FakeHost().respond('KilnLinks', () => ({ data: {}, rateLimit: null }))

    expect((await loadLinks(graphqlOf(host), ['o/gone'])).get('o/gone')).toEqual({
      state: 'error',
      message: 'GitHub did not give the repo.',
    })
  })

  it('gives the error of the second read to the repos of that read only', async () => {
    const files = linksAnswer({
      'joegaudet/meridian': {
        '.skillsaw/config.json': JSON.stringify({ docs: { tree: 'kb' } }),
      },
    })
    let reads = 0
    const links = await loadLinks(
      async (_query, variables) => {
        if (++reads === 2) throw new Error('GitHub is down.')
        return files(variables)
      },
      ['joegaudet/ember-lattice', 'joegaudet/meridian'],
    )

    expect(reads).toBe(2)
    expect(links.get('joegaudet/ember-lattice')!.state).toBe('ok')
    expect(links.get('joegaudet/meridian')).toEqual({ state: 'error', message: 'GitHub is down.' })
    expect([...links.keys()]).toEqual(['joegaudet/ember-lattice', 'joegaudet/meridian'])
  })

  it('says so for a repo that the second read did not give', async () => {
    const files = linksAnswer({
      'o/kb': { '.skillsaw/config.json': JSON.stringify({ docs: { tree: 'kb' } }) },
    })
    let reads = 0
    const links = await loadLinks(
      async (_query, variables) =>
        ++reads === 2 ? { data: {}, rateLimit: null } : files(variables),
      ['o/kb'],
    )

    expect(links.get('o/kb')).toEqual({
      state: 'error',
      message: 'GitHub did not give the repo.',
    })
  })

  it('makes no call with no repo', async () => {
    const host = new FakeHost()

    expect(await loadLinks(graphqlOf(host), [])).toEqual(new Map())
    expect(host.calls).toEqual([])
  })
})

describe('LinksCache', () => {
  it('reads a repo again after 15 minutes, and a failed read at the next refresh', () => {
    const cache = new LinksCache()
    cache.put(
      new Map([
        ['o/a', { state: 'none' }],
        ['o/b', { state: 'error', message: 'x' }],
      ]),
      0,
    )

    expect(LINKS_MAX_AGE_MS).toBe(15 * 60_000)
    expect(cache.due(['o/a', 'o/b', 'o/c'], 60_000)).toEqual(['o/b', 'o/c'])
    expect(cache.due(['o/a'], LINKS_MAX_AGE_MS)).toEqual(['o/a'])
    expect(cache.all()).toEqual(
      new Map([
        ['o/a', { state: 'none' }],
        ['o/b', { state: 'error', message: 'x' }],
      ]),
    )
  })

  it('forgets each repo at clear, for another account', () => {
    const cache = new LinksCache()
    cache.put(new Map([['o/a', { state: 'none' }]]), 0)

    cache.clear()

    expect(cache.due(['o/a'], 1)).toEqual(['o/a'])
    expect(cache.all().size).toBe(0)
  })
})
