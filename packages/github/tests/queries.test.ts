import { describe, expect, it } from 'vitest'
import { validate } from '@octokit/graphql-schema'
import {
  FIRST_LIST_QUERY,
  LIST_QUERY,
  PR_QUERY,
  PR_HISTORY_QUERY,
  insightStatesQuery,
  laddersQuery,
  linksQuery,
  pageQuery,
  readPage,
  listSearch,
  readLadders,
  readInsightStates,
  readLinks,
  restackQuery,
  readRestack,
} from '@kiln/github'

// Each query of Kiln must be valid against the GitHub schema of @octokit/graphql-schema
// 16.0.0. This is the check of spike FW-1, as a test: no name comes from memory.
describe('the queries are valid against the GitHub schema', () => {
  it('the list query', () => {
    expect(validate(LIST_QUERY).map(e => e.message)).toEqual([])
  })

  // GitHub computes the merge state, the lines, the checks and the counts of the other lists for
  // each list. For 50 pull requests that is 3 seconds more than the names, the branches and the
  // stacks (measured on 2026-12-28), so the first visit asks for those first.
  it('the first list query, with no field that GitHub must compute', () => {
    expect(validate(FIRST_LIST_QUERY).map(e => e.message)).toEqual([])
    for (const slow of ['merge', 'additions', 'deletions', 'statusCheckRollup', '$inbox'])
      expect(FIRST_LIST_QUERY).not.toContain(slow)
    for (const field of ['title', 'baseRefName', 'headRefName', 'reviewDecision', 'stackEntry'])
      expect(FIRST_LIST_QUERY).toContain(field)
  })

  it('the restack query for three pull requests', () => {
    const { query } = restackQuery([
      { key: 'a', owner: 'o', repo: 'r', base: 'main', head: 'one' },
      { key: 'b', owner: 'o', repo: 'r', base: 'one', head: 'two' },
      { key: 'c', owner: 'p', repo: 'q', base: 'main', head: 'x' },
    ])
    expect(validate(query).map(e => e.message)).toEqual([])
  })

  it('the links query for two repos', () => {
    const { query } = linksQuery([
      { owner: 'o', name: 'r', folder: 'docs' },
      { owner: 'p', name: 'q', folder: 'skillsaw' },
    ])
    expect(validate(query).map(e => e.message)).toEqual([])
  })

  it('the ladders query for three heads (FR-13)', () => {
    const { query } = laddersQuery([
      { key: 'a', owner: 'joegaudet', repo: 'kiln', oid: 'a'.repeat(40), folder: 'docs' },
      { key: 'b', owner: 'joegaudet', repo: 'kiln', oid: 'b'.repeat(40), folder: 'docs' },
      { key: 'c', owner: 'joegaudet', repo: 'kiln', oid: 'c'.repeat(40), folder: 'kb' },
    ])
    expect(validate(query).map(e => e.message)).toEqual([])
  })

  it('the insight states query for two pull requests (FR-23)', () => {
    const { query } = insightStatesQuery('joegaudet/ember-lattice', [241, 250])
    expect(validate(query).map(e => e.message)).toEqual([])
  })

  it('the page query of a PRD (FR-18)', () => {
    expect(validate(pageQuery('o/r', 'docs/prd/x/index.html').query).map(e => e.message)).toEqual(
      [],
    )
  })

  it('the page query reads a page at a commit: the report page of a round (FR-16)', () => {
    expect(pageQuery('o/r', 'docs/quality/x/index.html', 'abc123').variables.expression).toBe(
      'abc123:docs/quality/x/index.html',
    )
    expect(pageQuery('o/r', 'p').variables.expression).toBe('HEAD:p')
  })

  it('the query of the PR frame', () => {
    expect(validate(PR_QUERY).map(e => e.message)).toEqual([])
  })

  it('the history of the reviewed commit, for the patch IDs of DEC-21', () => {
    expect(validate(PR_HISTORY_QUERY).map(e => e.message)).toEqual([])
  })

  it('the list query reads the description, for the magic words of FR-7', () => {
    expect(LIST_QUERY).toMatch(/\n\s+body\n/)
  })

  it('the list query reads the header of a card: the lines, the counts of checks, the base (board Main)', () => {
    const flat = LIST_QUERY.replace(/\s+/g, ' ')
    for (const field of ['additions', 'deletions', 'baseRefOid', 'updatedAt', 'reviewDecision'])
      expect(LIST_QUERY).toContain(`\n          ${field}\n`)
    expect(flat).toContain('author { login }')
    // Only the counts of the connection: one node keeps the cost of the list low (NFR-6).
    expect(flat).toContain(
      'contexts(first: 1) { checkRunCount checkRunCountsByState { state count } statusContextCount statusContextCountsByState { state count } }',
    )
  })

  it('each query asks for the cost and the rest of the points', () => {
    for (const query of [
      FIRST_LIST_QUERY,
      LIST_QUERY,
      restackQuery([]).query,
      linksQuery([]).query,
      laddersQuery([]).query,
      pageQuery('o/r', 'p').query,
      PR_QUERY,
      PR_HISTORY_QUERY,
    ])
      expect(query.replace(/\s+/g, ' ')).toContain('rateLimit { cost remaining resetAt }')
  })
})

describe('the PR frame query (FR-9 to FR-12)', () => {
  it('asks for the fields of the list, so the header has the same signals', () => {
    for (const field of ['reviewDecision', 'mergeable', 'mergeStateStatus', 'isCrossRepository'])
      expect(PR_QUERY).toContain(field)
    for (const field of ['checkRunCountsByState', 'statusContextCountsByState'])
      expect(PR_QUERY).toContain(field)
  })

  it('reads the timeline of FR-10: commits, force pushes, reviews, comments, requests, states', () => {
    for (const type of [
      'PULL_REQUEST_COMMIT',
      'HEAD_REF_FORCE_PUSHED_EVENT',
      'PULL_REQUEST_REVIEW',
      'ISSUE_COMMENT',
      'REVIEW_REQUESTED_EVENT',
      'READY_FOR_REVIEW_EVENT',
      'CONVERT_TO_DRAFT_EVENT',
      'CLOSED_EVENT',
      'REOPENED_EVENT',
      'MERGED_EVENT',
    ])
      expect(PR_QUERY).toContain(type)
  })

  it('shows HTML only from bodyHTML, which the page filters with an allowlist', () => {
    expect(PR_QUERY).toContain('bodyHTML')
  })
})

describe('listSearch', () => {
  it('finds the open pull requests that the account created', () => {
    expect(listSearch('created')).toBe('is:pr is:open archived:false author:@me')
  })

  it('finds the open pull requests that ask for a review of the account', () => {
    expect(listSearch('review-requests')).toBe('is:pr is:open archived:false review-requested:@me')
  })

  // DEC-4 of the three-pane plan: the Inbox lists the pull requests that wait for the user.
  it('finds the open pull requests of others that name the account (the Inbox)', () => {
    expect(listSearch('inbox')).toBe('is:pr is:open archived:false involves:@me -author:@me')
  })
})

describe('restackQuery', () => {
  it('passes each name as a variable, never in the text of the query', () => {
    const { query, variables } = restackQuery([
      { key: 'a', owner: 'o"', repo: 'r', base: 'main', head: 'x") { evil }' },
    ])
    expect(query).not.toContain('evil')
    expect(variables).toEqual({ o0: 'o"', n0: 'r', b0: 'refs/heads/main', h0: 'x") { evil }' })
  })
})

describe('readRestack', () => {
  it('gives the commits that each head is behind its base, by key', () => {
    const items = [
      { key: 'a', owner: 'o', repo: 'r', base: 'main', head: 'one' },
      { key: 'b', owner: 'o', repo: 'r', base: 'one', head: 'two' },
      { key: 'c', owner: 'o', repo: 'r', base: 'gone', head: 'three' },
    ]
    const data = {
      p0: { ref: { compare: { behindBy: 0 } } },
      p1: { ref: { compare: { behindBy: 3 } } },
      p2: { ref: null },
    }
    expect(readRestack(items, data)).toEqual(
      new Map([
        ['a', 0],
        ['b', 3],
        ['c', null],
      ]),
    )
  })
})

describe('linksQuery', () => {
  it('reads the config, links.json and tree.json of each repo from the default branch', () => {
    const { query, variables } = linksQuery([
      { owner: 'joegaudet', name: 'ember-lattice', folder: 'docs' },
      { owner: 'o"', name: 'r', folder: 'skillsaw' },
    ])
    expect(query).toMatch(/^query KilnLinks\(/)
    expect(query).not.toContain('skillsaw')
    expect(variables).toEqual({
      o0: 'joegaudet',
      n0: 'ember-lattice',
      c0: 'HEAD:.skillsaw/config.json',
      l0: 'HEAD:docs/links.json',
      t0: 'HEAD:docs/tree.json',
      o1: 'o"',
      n1: 'r',
      c1: 'HEAD:.skillsaw/config.json',
      l1: 'HEAD:skillsaw/links.json',
      t1: 'HEAD:skillsaw/tree.json',
    })
  })
})

describe('pageQuery (FR-18)', () => {
  it('reads one page at the head of the default branch', () => {
    const { query, variables } = pageQuery(
      'joegaudet/ember-lattice',
      'docs/prd/2026-12-01-lattice-plan/index.html',
    )
    expect(query).toMatch(/^query KilnPage\(/)
    expect(variables).toEqual({
      owner: 'joegaudet',
      name: 'ember-lattice',
      expression: 'HEAD:docs/prd/2026-12-01-lattice-plan/index.html',
    })
  })

  it('gives the text, the cut of a big page, and null for a page that is not there', () => {
    expect(readPage({ repository: { object: { text: '<p>', isTruncated: false } } })).toEqual({
      text: '<p>',
      truncated: false,
    })
    expect(readPage({ repository: { object: { text: '<p', isTruncated: true } } })).toEqual({
      text: '<p',
      truncated: true,
    })
    expect(readPage({ repository: { object: null } })).toBeNull()
    expect(readPage({ repository: null })).toBeNull()
  })
})

describe('readLinks', () => {
  it('gives the text of each file, null for a file that is not there, and the cut of a big file', () => {
    const repos = [
      { owner: 'o', name: 'a', folder: 'docs' },
      { owner: 'o', name: 'b', folder: 'docs' },
      { owner: 'o', name: 'c', folder: 'docs' },
    ]
    const data = {
      r0: {
        config: null,
        links: { text: '{"version":1}', isTruncated: false },
        tree: { text: '{}', isTruncated: false },
      },
      r1: {
        config: { text: null, isTruncated: false },
        links: { text: 'x', isTruncated: true },
        tree: {},
      },
      r2: null,
    }
    expect(readLinks(repos, data)).toEqual([
      {
        config: null,
        links: { text: '{"version":1}', truncated: false },
        tree: { text: '{}', truncated: false },
      },
      { config: null, links: { text: 'x', truncated: true }, tree: null },
      null,
    ])
  })
})

describe('laddersQuery (FR-13)', () => {
  it('reads tree.json at the head commit of each pull request, with each name as a variable', () => {
    const { query, variables } = laddersQuery([
      { key: 'a', owner: 'joegaudet', repo: 'kiln', oid: 'a'.repeat(40), folder: 'docs' },
      { key: 'b', owner: 'o"', repo: 'r', oid: 'b'.repeat(40), folder: 'kb") { evil }' },
    ])
    expect(query).toMatch(/^query KilnLadders\(/)
    expect(query).not.toContain('evil')
    expect(variables).toEqual({
      o0: 'joegaudet',
      n0: 'kiln',
      e0: `${'a'.repeat(40)}:docs/tree.json`,
      o1: 'o"',
      n1: 'r',
      e1: `${'b'.repeat(40)}:kb") { evil }/tree.json`,
    })
  })
})

describe('readLadders', () => {
  it('gives the text of tree.json by key, or null with no file or no repo', () => {
    const items = [
      { key: 'a', owner: 'o', repo: 'r', oid: '1', folder: 'docs' },
      { key: 'b', owner: 'o', repo: 'r', oid: '2', folder: 'docs' },
      { key: 'c', owner: 'o', repo: 'gone', oid: '3', folder: 'docs' },
    ]
    const data = {
      p0: { tree: { text: '{}', isTruncated: false } },
      p1: { tree: null },
      p2: null,
    }
    expect(readLadders(items, data)).toEqual(
      new Map([
        ['a', { text: '{}', truncated: false }],
        ['b', null],
        ['c', null],
      ]),
    )
  })
})

describe('insightStatesQuery (FR-23)', () => {
  it('passes the repo and each number as a variable', () => {
    const { query, variables } = insightStatesQuery('joegaudet/ember-lattice', [241, 250])
    expect(query).toContain('query KilnInsightStates(')
    expect(query).not.toContain('241')
    expect(variables).toEqual({ owner: 'joegaudet', name: 'ember-lattice', p0: 241, p1: 250 })
  })

  it('gives the live state of each pull request, and leaves out one that GitHub did not give', () => {
    const states = readInsightStates([241, 250, 260], {
      repository: { p0: { state: 'MERGED' }, p1: { state: 'CLOSED' }, p2: null },
    })
    expect([...states]).toEqual([
      [241, 'MERGED'],
      [250, 'CLOSED'],
    ])
    expect([...readInsightStates([241], { repository: null })]).toEqual([])
  })
})
