import { describe, expect, it } from 'vitest'
import { FakeHost, linksAnswer } from '@kiln/host'
import {
  KILN_LIVERY,
  liveryOfConfig,
  loadLinks,
  loadServerLivery,
  loadTeamLivery,
  logoSrc,
  pickLivery,
  readLivery,
  safeSvg,
} from '@kiln/stacks'

const ACME = { name: 'Acme Review', accent: '#2f5bd3', paper: '#f2f4f8' }
const NORTHWIND = { name: 'Northwind', accent: '#0f766e', paper: '#eff5f3' }

describe('readLivery: the strict value of a livery (FR-7)', () => {
  it('reads the name, the colours and the logo', () => {
    expect(
      readLivery({ ...ACME, accentDark: '#8FA8FF', logo: '<svg viewBox="0 0 1 1"></svg>' }),
    ).toEqual({ ...ACME, accentDark: '#8fa8ff', logo: '<svg viewBox="0 0 1 1"></svg>' })
  })

  it('drops each bad value and keeps the others', () => {
    expect(
      readLivery({
        name: 'A name that is much longer than the forty characters of the rule',
        accent: 'red',
        paper: '#f2f4f8',
        accentDark: '#12345',
        logo: 42,
      }),
    ).toEqual({ paper: '#f2f4f8' })
    expect(readLivery({ name: '   ', accent: 'rgb(0,0,0)' })).toEqual({})
  })

  it('reads nothing from a value that is not an object', () => {
    expect(readLivery(null)).toEqual({})
    expect(readLivery('#2f5bd3')).toEqual({})
    expect(readLivery([ACME])).toEqual({})
  })

  it('trims the name, and keeps a name of 40 characters', () => {
    expect(readLivery({ name: '  Acme  ' })).toEqual({ name: 'Acme' })
    expect(readLivery({ name: 'x'.repeat(40) })).toEqual({ name: 'x'.repeat(40) })
    expect(readLivery({ name: 'x'.repeat(41) })).toEqual({})
  })

  it('takes a PNG logo as a data URI, and drops a logo that is a path', () => {
    expect(readLivery({ logo: 'data:image/png;base64,iVBORw0KGgo=' })).toEqual({
      logo: 'data:image/png;base64,iVBORw0KGgo=',
    })
    expect(readLivery({ logo: 'assets/logo.svg' })).toEqual({})
    expect(readLivery({ logo: 'data:text/html;base64,PHNjcmlwdD4=' })).toEqual({})
  })
})

describe('safeSvg: the logo with no script and no outside link', () => {
  it('removes scripts, event attributes, foreign objects and styles', () => {
    const svg = safeSvg(
      '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">' +
        '<script>alert(1)</script><script href="x.js"/><style>@import url(https://x.test/a.css)</style>' +
        '<foreignObject><iframe src="https://x.test"></iframe></foreignObject>' +
        '<rect width="1" height="1" onclick=\'alert(1)\' fill="#2f5bd3"/></svg>',
    )
    expect(svg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1" fill="#2f5bd3"/></svg>',
    )
  })

  it('removes each link out of the file, and keeps a link to a part of the file', () => {
    expect(
      safeSvg(
        '<svg><use href="#a"/><use xlink:href="https://x.test/s.svg#b"/><a href="javascript:alert(1)"/>' +
          '<image href="//x.test/i.png"/><rect style="fill: url(https://x.test/f)"/><rect style="fill: url(#g)"/></svg>',
      ),
    ).toBe('<svg><use href="#a"/><use/><a/><image/><rect/><rect style="fill: url(#g)"/></svg>')
  })

  // The security review of TP-10: a regex cleaner misses these. The logo then goes, all of it.
  it.each([
    '<svg/onload=alert(1)>',
    '<svg><script>alert(1)</svg>',
    '<svg><a/href="javascript:alert(1)"></a></svg>',
    '<svg><scr<script></script>ipt>alert(1)</script></svg>',
    '<svg><set attributeName="onmouseover" to="alert(1)"/></svg>',
  ])('gives null for a logo that still has a way to run a script: %s', svg => {
    expect(safeSvg(svg)).toBeNull()
  })

  it('gives null for a text that is not an SVG, or one that is too large', () => {
    expect(safeSvg('<html><body></body></html>')).toBeNull()
    expect(safeSvg(`<svg>${'a'.repeat(100_001)}</svg>`)).toBeNull()
  })

  it('gives the source of an image tag, so the logo never runs as markup', () => {
    expect(logoSrc('<svg viewBox="0 0 1 1"></svg>')).toBe(
      'data:image/svg+xml;charset=utf-8,%3Csvg%20viewBox%3D%220%200%201%201%22%3E%3C%2Fsvg%3E',
    )
    expect(logoSrc('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=')
  })
})

describe('pickLivery: server, then repo, then the Kiln look (ADR-0009)', () => {
  it('gives the server livery when the server and the repo have one', () => {
    expect(pickLivery(ACME, NORTHWIND)).toEqual({ ...ACME, accentDark: null, logo: null })
  })

  it('gives the repo livery when the server has none', () => {
    expect(pickLivery({}, NORTHWIND)).toEqual({ ...NORTHWIND, accentDark: null, logo: null })
  })

  it('gives the Kiln look with no livery, or with only bad values', () => {
    expect(pickLivery({}, {})).toEqual(KILN_LIVERY)
    expect(pickLivery(readLivery({ accent: 'blue', name: 'x'.repeat(41) }))).toEqual(KILN_LIVERY)
    expect(KILN_LIVERY).toEqual({
      name: 'Kiln',
      accent: '#b45309',
      accentDark: '#f59e0b',
      paper: '#f5f4f1',
      logo: null,
    })
  })

  it('takes each value from the first source that has it', () => {
    const server = readLivery({ name: 'Acme Review', accent: 'not a colour' })
    expect(pickLivery(server, NORTHWIND)).toEqual({
      name: 'Acme Review',
      accent: '#0f766e',
      accentDark: null,
      paper: '#eff5f3',
      logo: null,
    })
  })

  it('takes the dark accent from the source of the accent only', () => {
    expect(pickLivery({ accent: '#2f5bd3' }, { accent: '#0f766e', accentDark: '#5eead4' })).toEqual(
      { ...KILN_LIVERY, accent: '#2f5bd3', accentDark: null },
    )
    expect(pickLivery({ name: 'Acme' }, { accent: '#0f766e', accentDark: '#5eead4' })).toEqual({
      ...KILN_LIVERY,
      name: 'Acme',
      accent: '#0f766e',
      accentDark: '#5eead4',
    })
  })
})

describe('the sources of the livery', () => {
  it('reads the livery block of .skillsaw/config.json', () => {
    expect(
      liveryOfConfig(
        JSON.stringify({ livery: { name: 'Kiln', accent: '#b45309', accentDark: '#f59e0b' } }),
      ),
    ).toEqual({ name: 'Kiln', accent: '#b45309', accentDark: '#f59e0b' })
    // The logo of a repo is a path in the repo, so an inline logo there does not count.
    expect(
      liveryOfConfig(
        JSON.stringify({ livery: { name: 'Kiln', logo: '<svg viewBox="0 0 1 1"/>' } }),
      ),
    ).toEqual({ name: 'Kiln' })
    expect(liveryOfConfig(JSON.stringify({ tracker: {} }))).toEqual({})
    expect(liveryOfConfig('{ not json')).toEqual({})
    expect(liveryOfConfig(null)).toEqual({})
  })

  it('reads the team livery of the Kiln server, and nothing when the server has none or fails', async () => {
    const server = new FakeHost().serve('GET', '/team/livery', 200, ACME)
    expect(await loadServerLivery(server.kilnServer)).toEqual(ACME)
    expect(server.serverCalls).toEqual(['GET /team/livery'])

    const none = new FakeHost().serve('GET', '/team/livery', 404, { error: 'no livery' })
    expect(await loadServerLivery(none.kilnServer)).toEqual({})
    const bad = new FakeHost().serve('GET', '/team/livery', 200, 'not an object')
    expect(await loadServerLivery(bad.kilnServer)).toEqual({})
    const broken = new FakeHost().serve('GET', '/other', 200, {})
    expect(await loadServerLivery(broken.kilnServer)).toEqual({})
    expect(await loadServerLivery(undefined)).toEqual({})
  })

  it('reads "Built on Kiln" of the team livery too, and null when the server has no choice (TP-9)', async () => {
    const off = new FakeHost().serve('GET', '/team/livery', 200, { ...ACME, builtOnKiln: false })
    expect(await loadTeamLivery(off.kilnServer)).toEqual({ livery: ACME, builtOnKiln: false })
    const unset = new FakeHost().serve('GET', '/team/livery', 200, ACME)
    expect(await loadTeamLivery(unset.kilnServer)).toEqual({ livery: ACME, builtOnKiln: null })
    const bad = new FakeHost().serve('GET', '/team/livery', 200, { ...ACME, builtOnKiln: 'no' })
    expect(await loadTeamLivery(bad.kilnServer)).toEqual({ livery: ACME, builtOnKiln: null })
    expect(await loadTeamLivery(undefined)).toEqual({ livery: {}, builtOnKiln: null })
  })

  it('reads the livery of each repo in the links query, also for a repo with no links.json', async () => {
    const host = new FakeHost().respond(
      'KilnLinks',
      linksAnswer({
        'joegaudet/kiln': {
          '.skillsaw/config.json': JSON.stringify({ livery: { name: 'Kiln', accent: '#b45309' } }),
        },
      }),
    )

    const links = await loadLinks(
      (query, variables) => host.github.graphql(query, variables, 'joegaudet'),
      ['joegaudet/ember-lattice', 'joegaudet/kiln'],
    )

    expect(host.calls.map(c => c.operation)).toEqual(['KilnLinks'])
    expect(links.get('joegaudet/kiln')).toEqual({
      state: 'none',
      livery: { name: 'Kiln', accent: '#b45309' },
    })
    const lattice = links.get('joegaudet/ember-lattice')
    expect(lattice?.state === 'ok' && lattice.livery).toBeUndefined()
  })
})
