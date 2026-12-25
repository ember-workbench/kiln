import { describe, expect, it } from 'vitest'
import {
  Gap,
  IssueSource,
  findIssue,
  insightHint,
  knownKeys,
  linksMarkdown,
  pageUrl,
  parseLinks,
  planLines,
  plansOf,
  prLinks,
  repoDocs,
  reportPage,
  treeFolder,
  workItemsOf,
  type PrLinks,
  type RepoLinks,
} from '@kiln/stacks'
import { harnessedLinksWithInsights, latticeLinks, latticeLinksV3, latticeTree } from '@kiln/host'
import { pr, stack12 } from './fixtures.ts'

const PRD = 'prd/2026-12-01-lattice-plan'
const TEMPLATE = 'prd/2026-12-04-template-configuration'
const PRD_URL = 'https://claude.ai/artifact/LatticePlan'

/** The links of joegaudet/ember-lattice: the Lattice plan, published, with LAT as the space. */
function lattice(file: object = latticeLinks()): RepoLinks {
  return {
    state: 'ok',
    docs: repoDocs({
      folder: 'docs',
      links: parseLinks(JSON.stringify(file)),
      tree: JSON.stringify(latticeTree()),
      config: '{"tracker":{"pagesUrl":"https://ember-workbench.dev/ember-lattice/"}}',
    }),
  }
}

const NONE: RepoLinks = { state: 'none' }

describe('parseLinks', () => {
  it('reads links.json of the version 1', () => {
    const links = parseLinks(JSON.stringify(latticeLinks()))

    expect(links.issues['LAT-42']).toEqual([`${PRD}#WI-8`])
    expect(links.items[`${PRD}#WI-8`]!.title).toBe('Port the virtualizer tests')
  })

  it('reads an item of version 1 with no estimate, no team and no state (Tracker FR-7)', () => {
    const links = parseLinks(JSON.stringify(latticeLinks()))

    expect(links.version).toBe(1)
    expect(links.items[`${PRD}#WI-8`]).toMatchObject({ estimate: null, team: null, state: null })
  })

  it('reads version 2 with no estimate: its estimates are in points, not days', () => {
    const links = parseLinks(JSON.stringify({ ...latticeLinksV3(), version: 2 }))

    expect(links.version).toBe(2)
    expect(links.items[`${TEMPLATE}#WI-6`]).toMatchObject({
      estimate: null,
      team: 'Editing and UI',
      state: 'started',
    })
  })

  it('reads the three estimates in days, the team and the state of version 3 (Tracker FR-7)', () => {
    const links = parseLinks(JSON.stringify(latticeLinksV3()))

    expect(links.version).toBe(3)
    expect(links.items[`${TEMPLATE}#WI-6`]).toEqual({
      title: 'Column args of editing, ui, column types and charts',
      issue: null,
      reqs: ['FR-8'],
      decisions: [],
      adrs: [],
      depends: ['WI-2', 'WI-3'],
      estimate: { min: 3, median: 5, max: 13 },
      team: 'Editing and UI',
      state: 'started',
    })
    // The chips of version 1 read the same.
    expect(links.issues['LAT-42']).toEqual([`${PRD}#WI-8`])
  })

  it('reads a card with no range as a median with no minimum and no maximum', () => {
    const links = parseLinks(JSON.stringify(latticeLinksV3()))

    expect(links.items[`${PRD}#WI-8`]!.estimate).toEqual({ min: null, median: 8, max: null })
  })

  it('reads a median of 0 as no estimate: skillsaw writes 0 for a card with none', () => {
    const file = latticeLinksV3()
    Object.assign(file.items[`${TEMPLATE}#WI-9`]!, { min: null, median: 0, max: null })

    const links = parseLinks(JSON.stringify(file))

    expect(links.items[`${TEMPLATE}#WI-9`]!.estimate).toBeNull()
  })

  it('leaves out an item of version 2 with a bad estimate, and keeps the others', () => {
    const file = latticeLinksV3()
    Object.assign(file.items[`${TEMPLATE}#WI-9`]!, { min: 'two' })

    const links = parseLinks(JSON.stringify(file))

    expect(links.items[`${TEMPLATE}#WI-9`]).toBeUndefined()
    expect(links.items[`${TEMPLATE}#WI-10`]!.estimate).toEqual({ min: 5, median: 8, max: 13 })
  })

  it('reads the insights of version 2: ID, title, kind, state, pull request, evidence and recurrence (FR-11, FR-23)', () => {
    const links = parseLinks(JSON.stringify(latticeLinksV3()))

    expect(Object.keys(links.insights)).toEqual([
      'console-log-in-src',
      'dialog-focus-return',
      'raw-colors-in-css',
      'skipped-a11y-audit',
    ])
    expect(links.insights['console-log-in-src']).toEqual({
      title: 'A console.log stays in src',
      kind: 'check',
      state: 'open',
      pr: 'https://github.com/joegaudet/ember-lattice/pull/241',
      evidence: [212, 219, 223, 230],
      recurrence: null,
      why: null,
      findings: [],
      replay: null,
      dismissed: null,
    })
    expect(links.insights['dialog-focus-return']).toMatchObject({
      state: 'measured',
      recurrence: { before: [3, 10], after: [1, 10] },
    })
    expect(links.insights['raw-colors-in-css']!.pr).toBeNull()
  })

  it('reads the insights of version 1 (FR-11)', () => {
    const links = parseLinks(JSON.stringify(latticeLinks()))

    expect(links.insights['skipped-a11y-audit']).toMatchObject({ kind: 'rule', state: 'dismissed' })
  })

  it('reads a links.json with no insights key as no insights (FR-11)', () => {
    const { insights: _, ...file } = latticeLinksV3()

    expect(parseLinks(JSON.stringify(file)).insights).toEqual({})
  })

  it('leaves out a bad insight, and keeps the others (FR-11)', () => {
    const file = latticeLinksV3()
    const insights = file.insights as Record<string, Record<string, unknown>>
    insights['console-log-in-src']!.pr = 'javascript:alert(1)'
    insights['dialog-focus-return']!.evidence = ['#210']
    insights['raw-colors-in-css']!.title = 7

    const links = parseLinks(JSON.stringify(file))

    expect(Object.keys(links.insights)).toEqual(['skipped-a11y-audit'])
  })

  it('reads the optional why, findings, replay and dismissed note of a group (board InsightsCoder)', () => {
    const links = parseLinks(JSON.stringify(harnessedLinksWithInsights()))

    expect(Object.keys(links.insights)).toEqual([
      'console-log-in-src',
      'state-label-cq-cc',
      'dialog-focus-return',
      'github-query-schema-test',
    ])
    const check = links.insights['console-log-in-src']!
    expect(check.why).toBe(
      'ESLint finds it on each push, so no person must see it. The fix adds no-console for src/.',
    )
    expect(check.findings[0]).toEqual({
      pr: 131,
      round: 2,
      branch: 'feat/worker-pool',
      date: '2026-11-18',
      text: 'A console.log prints each worker start. Use the logger or remove it.',
      path: 'packages/runner/src/pool.ts:57',
      state: 'fixed',
    })
    expect(check.replay).toEqual({ flagged: 4, newHits: 0 })
    expect(check.dismissed).toBeNull()
    expect(links.insights['github-query-schema-test']!.dismissed).toEqual({
      on: '2026-11-20',
      reason: 'The team writes these by hand.',
    })
  })

  it('reads a group of FR-11 with no optional part as no why, no findings, no replay and no note', () => {
    const insight = parseLinks(JSON.stringify(latticeLinksV3())).insights['console-log-in-src']!

    expect([insight.why, insight.findings, insight.replay, insight.dismissed]).toEqual([
      null,
      [],
      null,
      null,
    ])
  })

  it('leaves out only the group with a bad finding, and keeps the links of the file', () => {
    const file = harnessedLinksWithInsights()
    ;(file.insights['console-log-in-src'].findings[0] as Record<string, unknown>).pr = '#131'

    const links = parseLinks(JSON.stringify(file))

    expect(Object.keys(links.insights)).toEqual([
      'state-label-cq-cc',
      'dialog-focus-return',
      'github-query-schema-test',
    ])
    expect(Object.keys(links.items)).toHaveLength(5)
  })

  it('refuses a links.json of an unknown version (FR-7)', () => {
    expect(() => parseLinks(JSON.stringify({ ...latticeLinks(), version: 4 }))).toThrow(
      'links.json has the version 4. Kiln reads the versions 1, 2, 3.',
    )
  })

  it('refuses a file that is not a links file', () => {
    expect(() => parseLinks('{"version":1')).toThrow('links.json is not valid JSON.')
    expect(() => parseLinks('[]')).toThrow(
      'links.json has the version none. Kiln reads the versions 1, 2, 3.',
    )
    expect(() => parseLinks('{"version":1,"issues":[]}')).toThrow(
      'Kiln cannot read links.json: issues: not an object.',
    )
  })

  it('leaves out an item whose issue link is not https, and keeps the others (rebuild WI-6)', () => {
    const file = latticeLinks()
    file.items[`${PRD}#WI-7`]!.issue = 'javascript:alert(1)'

    const links = parseLinks(JSON.stringify(file))

    expect(links.items[`${PRD}#WI-7`]).toBeUndefined()
    expect(links.items[`${PRD}#WI-8`]!.issue).toBe(
      'https://linear.app/workbench/issue/LAT-42/port-the-tests',
    )
    expect(Object.keys(links.pages)).toHaveLength(3)
  })

  it('leaves out a page whose tracker link is not https', () => {
    const file = latticeLinks()
    const pages = file.pages as Record<string, { kind: string; tracker: object | null }>
    const onePager = Object.values(pages).find(page => page.kind === 'one-pager')!
    onePager.tracker = { kind: 'project', url: 'javascript:alert(1)' }

    const links = parseLinks(JSON.stringify(file))

    expect(Object.values(links.pages).map(page => page.kind)).toEqual(['prd', 'adr'])
  })

  it('refuses a links file whose issue URL rule is not https', () => {
    const file = latticeLinks()
    file.tracker.issueUrl = 'javascript:alert("{id}")'

    expect(() => parseLinks(JSON.stringify(file))).toThrow(
      'Kiln cannot read links.json: tracker.issueUrl: not an https URL.',
    )
  })
})

describe('treeFolder: the folder of links.json, with the rule of skillsaw', () => {
  it('is docs with no config, or a config with no docs section', () => {
    expect(treeFolder(null)).toBe('docs')
    expect(treeFolder('{"livery":{"name":"Kiln"}}')).toBe('docs')
    expect(treeFolder('not json')).toBe('docs')
  })

  it('is docs.tree when the config sets it', () => {
    expect(treeFolder('{"docs":{"tree":"kb","adr":"skillsaw/adr"}}')).toBe('kb')
  })

  it('is the common parent of the kind folders, with each other kind next to them', () => {
    expect(treeFolder('{"docs":{"adr":"skillsaw/adr","prd":"skillsaw/prd"}}')).toBe('skillsaw')
    expect(treeFolder('{"docs":{"adr":"skillsaw/adr"}}')).toBe('skillsaw')
    expect(treeFolder('{"docs":{"adr":"docs/decisions"}}')).toBe('docs')
    expect(treeFolder('{"docs":{"adr":"a/adr","prd":"b/prd"}}')).toBe('docs')
  })
})

describe('knownKeys', () => {
  it('has the space of each tracker and the key of each issue of each links file', () => {
    const other: RepoLinks = {
      state: 'ok',
      docs: repoDocs({
        folder: 'docs',
        links: parseLinks(
          JSON.stringify({
            ...latticeLinks(),
            tracker: { kind: 'jira', space: 'SHOP' },
            issues: { 'MER-3': [], 'joegaudet/kiln#4': [], 'https://x.example/7': [] },
          }),
        ),
        tree: null,
        config: null,
      }),
    }

    expect(
      [...knownKeys([lattice(), other, NONE, { state: 'error', message: 'x' }])].sort(),
    ).toEqual(['LAT', 'MER', 'SHOP'])
  })

  it('has the key of a Kiln team, so the links read Kiln keys (Tracker WI-15)', () => {
    const kiln = lattice({ ...latticeLinksV3(), tracker: { kind: 'kiln', space: 'KLN' } })
    const keys = knownKeys([kiln])
    expect(keys.has('KLN')).toBe(true)
    const pr = { repo: 'joegaudet/kiln', head: 'kln-14-stick-edits', title: 'Edits', body: '' }
    expect(prLinks(pr, kiln, keys)!.issue).toMatchObject({
      id: 'KLN-14',
      source: IssueSource.Branch,
    })
  })
})

describe('findIssue: the issue ID by the rules of Linear (FR-7)', () => {
  const keys = new Set(['LAT', 'MER'])
  const find = (fields: { head?: string; title?: string; body?: string }) =>
    findIssue(
      { repo: 'joegaudet/ember-lattice', head: 'x', title: 'Change', body: '', ...fields },
      keys,
    )

  it('finds the ID after a magic word in the description', () => {
    expect(find({ body: 'Port the tests.\n\nFixes LAT-42' })).toEqual({
      id: 'LAT-42',
      source: IssueSource.Description,
      quote: 'Fixes LAT-42',
    })
    expect(find({ body: 'part of mer-22, and more' })).toEqual({
      id: 'MER-22',
      source: IssueSource.Description,
      quote: 'part of mer-22',
    })
    expect(find({ body: 'Closes: [LAT-7](https://linear.app/w/issue/LAT-7)' })!.id).toBe('LAT-7')
  })

  it('does not take an ID in the description with no magic word', () => {
    expect(find({ body: 'See LAT-42 for the reason.' })).toBeNull()
  })

  it('finds the ID in the branch name, then in the title, before the description', () => {
    expect(find({ head: 'joe/lat-42-port-tests', title: 'MER-1 x', body: 'Fixes MER-2' })).toEqual({
      id: 'LAT-42',
      source: IssueSource.Branch,
      quote: 'joe/lat-42-port-tests',
    })
    expect(find({ title: '[MER-1] Cache the rows', body: 'Fixes MER-2' })).toEqual({
      id: 'MER-1',
      source: IssueSource.Title,
      quote: '[MER-1] Cache the rows',
    })
    expect(find({ head: 'feature_lat-9' })!.id).toBe('LAT-9')
  })

  it('takes only the keys of a links file: feat/ABC-12-cache has no issue', () => {
    expect(find({ head: 'feat/ABC-12-cache' })).toBeNull()
    expect(find({ head: 'flat-42' })).toBeNull()
    expect(find({ head: 'lat-42x' })!.id).toBe('LAT-42')
  })

  it('reads a long run of spaces after a magic word in a short time', () => {
    const body = `fixes${' '.repeat(65_000)}x`
    const start = performance.now()

    expect(findIssue({ ...pr({ number: 1 }), body }, new Set(['LAT']))).toBeNull()
    expect(performance.now() - start).toBeLessThan(2_000)
    expect(
      findIssue({ ...pr({ number: 1 }), body: 'Fixes  :  [LAT-7]' }, new Set(['LAT']))?.id,
    ).toBe('LAT-7')
  })

  it('reads a GitHub issue after a magic word, in the repo or in another repo', () => {
    expect(find({ body: 'Closes #12' })).toEqual({
      id: 'joegaudet/ember-lattice#12',
      source: IssueSource.Description,
      quote: 'Closes #12',
    })
    expect(find({ body: 'Resolves joegaudet/kiln#3' })!.id).toBe('joegaudet/kiln#3')
    expect(find({ body: 'Step #12 of the guide' })).toBeNull()
  })
})

describe('prLinks: the chips and the gap mark of a pull request', () => {
  const p226 = (fields = {}) =>
    pr({ number: 226, title: 'Port the virtualizer test file', body: 'Fixes LAT-42', ...fields })

  it('gives #226 with "Fixes LAT-42" the chips LAT-42, WI-8 and ADR-0003 (FR-7)', () => {
    const repo = lattice()

    const links = prLinks(p226(), repo, knownKeys([repo]))!

    expect(links.gap).toBeNull()
    expect(links.issue).toEqual({
      id: 'LAT-42',
      source: IssueSource.Description,
      quote: 'Fixes LAT-42',
      url: 'https://linear.app/workbench/issue/LAT-42',
    })
    expect(links.items).toEqual([
      {
        key: `${PRD}#WI-8`,
        id: 'WI-8',
        title: 'Port the virtualizer tests',
        reqs: ['FR-3', 'NFR-1'],
        decisions: ['DEC-2'],
        url: `${PRD_URL}#WI-8`,
        prd: { key: PRD, title: 'Lattice plan', url: PRD_URL },
      },
    ])
    expect(links.adrs).toEqual([
      {
        key: 'adr/0003-port-tests-first',
        label: 'ADR-0003',
        title: 'Port the tests first',
        url: 'https://ember-workbench.dev/ember-lattice/docs/adr/0003-port-tests-first/index.html',
      },
    ])
    expect(links.project).toEqual({
      kind: 'project',
      url: 'https://linear.app/workbench/project/lattice',
      name: 'Lattice',
    })
  })

  it('marks No issue, Not in a plan and No knowledge base', () => {
    const repo = lattice()
    const keys = knownKeys([repo])

    expect(prLinks(p226({ body: '' }), repo, keys)!.gap).toBe(Gap.NoIssue)
    expect(prLinks(p226({ body: 'Fixes LAT-99' }), repo, keys)).toMatchObject({
      gap: Gap.NotInPlan,
      issue: { id: 'LAT-99', url: 'https://linear.app/workbench/issue/LAT-99' },
      items: [],
    })
    expect(prLinks(p226(), NONE, keys)).toMatchObject({
      gap: Gap.NoKnowledgeBase,
      issue: { id: 'LAT-42' },
      items: [],
    })
  })

  it('gives nothing while the links of the repo are not read, or when the read failed', () => {
    expect(prLinks(p226(), undefined, new Set())).toBeNull()
    expect(prLinks(p226(), { state: 'error', message: 'x' }, new Set())).toBeNull()
  })

  it('opens a GitHub issue on GitHub, and an issue with no URL rule from its work item', () => {
    const plain = lattice({ ...latticeLinks(), tracker: null })
    const keys = new Set(['LAT'])

    expect(prLinks(p226(), plain, keys)!.issue!.url).toBe(
      'https://linear.app/workbench/issue/LAT-42/port-the-tests',
    )
    expect(prLinks(p226({ body: 'Fixes #12' }), plain, keys)!.issue!.url).toBe(
      'https://github.com/joegaudet/ember-lattice/issues/12',
    )
    expect(prLinks(p226({ body: 'Fixes LAT-99' }), plain, keys)!.issue!.url).toBeNull()
  })
})

describe('pageUrl', () => {
  it('opens the published page, else the page under pagesUrl, else nothing', () => {
    const docs = repoDocs({
      folder: 'docs',
      links: parseLinks(JSON.stringify(latticeLinks())),
      tree: JSON.stringify(latticeTree()),
      config: '{"tracker":{"pagesUrl":"https://ember-workbench.dev/ember-lattice/"}}',
    })

    expect(pageUrl(docs, PRD, 'WI-8')).toBe(`${PRD_URL}#WI-8`)
    expect(pageUrl(docs, 'adr/0003-port-tests-first')).toBe(
      'https://ember-workbench.dev/ember-lattice/docs/adr/0003-port-tests-first/index.html',
    )
    expect(pageUrl({ ...docs, pagesUrl: null }, 'adr/0003-port-tests-first')).toBeNull()
    expect(pageUrl(docs, 'prd/unknown')).toBeNull()
  })
})

describe('reportPage: the report page of a polish round (FR-16)', () => {
  const docs = repoDocs({
    folder: 'docs',
    links: parseLinks(JSON.stringify(latticeLinks())),
    tree: JSON.stringify(latticeTree()),
    config: '{"tracker":{"pagesUrl":"https://joegaudet.com/ember-lattice/"}}',
  })

  it('gives the path of the page key in the quality folder, and its address under pagesUrl', () => {
    expect(reportPage(docs, 'quality/2026-12-06-feat-playwright-driver')).toEqual({
      key: 'quality/2026-12-06-feat-playwright-driver',
      path: 'docs/quality/2026-12-06-feat-playwright-driver/index.html',
      url: 'https://joegaudet.com/ember-lattice/docs/quality/2026-12-06-feat-playwright-driver/index.html',
    })
    expect(reportPage({ ...docs, pagesUrl: null }, 'quality/a')?.url).toBeNull()
  })

  it('refuses a claude.ai link and a key that leaves the quality folder: tree.json is untrusted', () => {
    expect(reportPage(docs, 'https://claude.ai/artifact/Round2')).toBeNull()
    expect(reportPage(docs, 'quality/../prd/x')).toBeNull()
    expect(reportPage(docs, 'quality/a:b')).toBeNull()
    expect(reportPage(docs, 'prd/2026-12-01-lattice-plan')).toBeNull()
    expect(reportPage(docs, 'quality/')).toBeNull()
  })
})

describe('planLines: the plan line of a stack', () => {
  it('names each PRD of the stack, its work items in order, and its project', () => {
    const repo = lattice()
    const keys = knownKeys([repo])
    const bodies: Record<number, string> = {
      224: 'Fixes LAT-41',
      226: 'Fixes LAT-42',
      229: 'Part of LAT-42',
      231: '',
    }
    const all = stack12().map(p => prLinks({ ...p, body: bodies[p.number]! }, repo, keys))

    expect(planLines(all)).toEqual([
      {
        prd: { key: PRD, title: 'Lattice plan', url: PRD_URL },
        items: [
          { id: 'WI-7', url: `${PRD_URL}#WI-7` },
          { id: 'WI-8', url: `${PRD_URL}#WI-8` },
        ],
        project: {
          kind: 'project',
          url: 'https://linear.app/workbench/project/lattice',
          name: 'Lattice',
        },
      },
    ])
  })

  it('has no line when no pull request of the stack is in a plan', () => {
    expect(planLines([null, prLinks(pr({ number: 1 }), NONE, new Set())])).toEqual([])
  })
})

describe('linksMarkdown', () => {
  it('gives the links of a pull request as Markdown, for Copy as Markdown', () => {
    const repo = lattice()
    const p = pr({ number: 226, title: 'Port the virtualizer test file', body: 'Fixes LAT-42' })

    expect(linksMarkdown(p, prLinks(p, repo, knownKeys([repo]))!)).toBe(
      [
        '### #226 Port the virtualizer test file',
        '',
        '- Issue: [LAT-42](https://linear.app/workbench/issue/LAT-42) (from the description: "Fixes LAT-42")',
        `- Work item: [WI-8 Port the virtualizer tests](${PRD_URL}#WI-8) in the PRD [Lattice plan](${PRD_URL})`,
        '- Covers: FR-3, NFR-1',
        '- Decisions: DEC-2',
        '- ADRs: [ADR-0003 Port the tests first](https://ember-workbench.dev/ember-lattice/docs/adr/0003-port-tests-first/index.html)',
        '- Project: https://linear.app/workbench/project/lattice',
        '',
      ].join('\n'),
    )
  })
})

describe('linksMarkdown with parts that are not there', () => {
  const issue = {
    id: 'LAT-1',
    source: IssueSource.Branch,
    quote: 'lat-1-x',
    url: null,
  }
  const text = (links: Partial<PrLinks>) =>
    linksMarkdown(pr({ number: 7, title: 'T' }), {
      issue: null,
      items: [],
      adrs: [],
      project: null,
      gap: null,
      ...links,
    })

  it('gives only the title with no link', () => {
    expect(text({})).toBe('### #7 T\n\n')
  })

  it('gives an issue with no URL as text, an epic and the gap', () => {
    expect(
      text({
        issue,
        project: { kind: 'epic', url: 'https://jira.example/1' },
        gap: Gap.NotInPlan,
      }),
    ).toBe(
      `### #7 T\n\n- Issue: LAT-1 (${IssueSource.Branch.text})\n- Epic: https://jira.example/1\n- Not in a plan\n`,
    )
  })

  it('writes no line for a work item with no requirement and no decision', () => {
    const prd = { key: 'prd/a', title: 'A', url: null }
    const item = { key: 'prd/a#WI-1', id: 'WI-1', title: 'One', reqs: [], decisions: [] }

    expect(text({ items: [{ ...item, url: null, prd }] })).toBe(
      '### #7 T\n\n- Work item: WI-1 One in the PRD A\n',
    )
  })
})

describe('prLinks with pages that are not in the file', () => {
  it('names a page by its key, and gives no project', () => {
    const file = {
      ...latticeLinks(),
      issues: { 'LAT-1': ['prd/gone#WI-1', 'prd/gone#WI-none'] },
      items: {
        'prd/gone#WI-1': {
          title: 'One',
          issue: null,
          reqs: [],
          decisions: [],
          adrs: ['adr/0009-gone', 'adr/draft', 'adr/0009-gone'],
          depends: [],
        },
      },
      pages: {},
    }
    const repo = lattice(file)
    const found = prLinks(pr({ number: 1, head: 'lat-1' }), repo, new Set(['LAT']))!

    expect(found.items).toHaveLength(1)
    expect(found.items[0]).toMatchObject({
      id: 'WI-1',
      prd: { key: 'prd/gone', title: 'prd/gone' },
    })
    expect(found.adrs.map(adr => [adr.label, adr.title])).toEqual([
      ['ADR-0009', 'adr/0009-gone'],
      ['ADR-adr/draft', 'adr/draft'],
    ])
    expect(found.project).toBeNull()
    expect(found.gap).toBeNull()
  })
})

describe('repoDocs', () => {
  it('keeps only the https links of the published pages', () => {
    const docs = repoDocs({
      folder: 'docs',
      links: parseLinks(JSON.stringify(latticeLinks())),
      tree: JSON.stringify({
        published: {
          'prd/a': { url: 'https://claude.ai/a' },
          'prd/b': { url: 'http://claude.ai/b' },
          'prd/c': { url: 7 },
          'prd/d': null,
        },
      }),
      config: JSON.stringify({ tracker: { pagesUrl: 'http://pages.example' } }),
    })

    expect(docs.published).toEqual({ 'prd/a': 'https://claude.ai/a' })
    expect(docs.pagesUrl).toBeNull()
  })
})

describe('the plans of a links file (Kiln Tracker FR-7)', () => {
  it('leaves out an item that is in no PRD, and sorts the plans by key', () => {
    const item = { title: 'One', issue: null, reqs: [], decisions: [], adrs: [], depends: [] }
    const file = {
      ...latticeLinks(),
      items: { 'prd/b#WI-1': item, 'prd/a#WI-1': item, 'idea/x#WI-1': item, loose: item },
      pages: {},
    }

    expect(plansOf(parseLinks(JSON.stringify(file))).map(plan => [plan.key, plan.title])).toEqual([
      ['prd/a', 'prd/a'],
      ['prd/b', 'prd/b'],
    ])
  })

  it('lists each PRD with work items: its folder, title, item count and estimates', () => {
    expect(plansOf(parseLinks(JSON.stringify(latticeLinksV3())))).toEqual([
      {
        key: PRD,
        folder: '2026-12-01-lattice-plan',
        title: 'Lattice plan',
        items: 2,
        estimated: true,
      },
      {
        key: TEMPLATE,
        folder: '2026-12-04-template-configuration',
        title: 'The template is the configuration',
        items: 11,
        estimated: true,
      },
    ])
  })

  it('says that a plan of version 1 has no estimates', () => {
    expect(plansOf(parseLinks(JSON.stringify(latticeLinks())))).toEqual([
      {
        key: PRD,
        folder: '2026-12-01-lattice-plan',
        title: 'Lattice plan',
        items: 2,
        estimated: false,
      },
    ])
  })

  it('gives the work items of one plan in order of number, with their blockers', () => {
    const items = workItemsOf(parseLinks(JSON.stringify(latticeLinksV3())), TEMPLATE)

    expect(items.map(item => item.id)).toEqual([
      'WI-1',
      'WI-2',
      'WI-3',
      'WI-4',
      'WI-5',
      'WI-6',
      'WI-7',
      'WI-8',
      'WI-9',
      'WI-10',
      'WI-11',
    ])
    expect(items[10]).toEqual({
      id: 'WI-11',
      title: 'Guide, site, llms.txt, READMEs and stories',
      team: 'Docs',
      state: 'todo',
      estimate: { min: 5, median: 8, max: 21 },
      blockers: ['WI-8', 'WI-9', 'WI-10'],
    })
  })

  it('gives no work item for a plan that is not in the file', () => {
    expect(workItemsOf(parseLinks(JSON.stringify(latticeLinksV3())), 'prd/none')).toEqual([])
  })
})

describe('insightHint (FR-24)', () => {
  const links = () => parseLinks(JSON.stringify(latticeLinksV3()))

  it('gives the group of a pull request that is evidence, with the count of the other pull requests (FR-24)', () => {
    expect(insightHint(links(), 219)).toEqual({
      id: 'console-log-in-src',
      title: 'A console.log stays in src',
      others: 3,
      url: 'https://github.com/joegaudet/ember-lattice/pull/241',
      text: 'Coder insights: this pull request is in a group that came back in 3 other pull requests',
    })
  })

  it('gives no link for a group with no pull request, and one "other pull request" in the singular (FR-24)', () => {
    const file = links()
    const hint = insightHint(
      {
        ...file,
        insights: { one: { ...file.insights['raw-colors-in-css']!, evidence: [205, 214, 214] } },
      },
      214,
    )

    expect(hint?.url).toBeNull()
    expect(hint?.text).toBe(
      'Coder insights: this pull request is in a group that came back in 1 other pull request',
    )
  })

  it('gives null for a pull request that is in no group, or only in a dismissed group (FR-24)', () => {
    expect(insightHint(links(), 999)).toBeNull()
    expect(insightHint(links(), 207)).toBeNull()
  })
})
