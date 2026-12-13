// The data of the performance test of NFR-5: a Created list of 100 open pull requests in 12
// repos, and a diff of 3,000 changed lines in 40 files. Also the plan of 1,000 work items of
// NFR-1 of the Tracker PRD, as links.json version 2. The shapes are the recorded answers of
// the other fixtures: the list nodes of the KilnList query, and the entries of the REST list of
// the files of a pull request.
// https://docs.github.com/en/rest/pulls/pulls#list-pull-requests-files
import type { DiffEntry, ListNode } from '@kiln/github'
import { listNode } from './fixtures.ts'
import { patchOf } from './pr-fixtures.ts'

const REPOS = 12
/** In each repo, each group of 4 pull requests is a branch chain: each one is on the last. */
const CHAIN = 4

/** 100 open pull requests in 12 repos, newest first, with branch chains of 4. */
export function perfListNodes(count = 100, repos = REPOS): ListNode[] {
  return Array.from({ length: count }, (_, i) => {
    const repo = `joegaudet/perf-repo-${String(i % repos).padStart(2, '0')}`
    const inRepo = Math.floor(i / repos)
    const number = 500 + inRepo
    const link = inRepo % CHAIN
    return listNode({
      number,
      title: `Change ${inRepo + 1} of ${repo.split('/')[1]}: update the measure of the rows`,
      repository: { nameWithOwner: repo },
      headRefName: `perf/${number}`,
      baseRefName: link === 0 ? 'main' : `perf/${number - 1}`,
      updatedAt: new Date(Date.UTC(2026, 11, 4, 12) - i * 60_000).toISOString(),
    })
  })
}

/** The files of a diff of 3,000 changed lines in 40 files: 50 added and 25 removed in each. */
export function perfFiles(files = 40, added = 50, removed = 25): DiffEntry[] {
  return Array.from({ length: files }, (_, i) => {
    const filename = `packages/perf/src/part-${String(i + 1).padStart(2, '0')}.ts`
    return {
      filename,
      status: 'modified',
      additions: added,
      deletions: removed,
      patch: patchOf(filename, added, removed),
      blob_url: `https://github.com/ember-workbench/ember-lattice/blob/${'c4bbbbb'.padEnd(40, '0')}/${filename}`,
    }
  })
}

const PERF_PLAN = 'prd/2026-12-06-perf-plan'
const PERF_TEAMS = ['Render', 'Data', 'UI', 'Editing', 'Docs']
const PERF_MEDIANS = [1, 2, 3, 5, 8]
/** The states of the open items, in turn. */
const PERF_OPEN = ['review', 'started', 'todo', 'todo', 'todo']

/**
 * links.json version 2 with one plan of 1,000 work items in 5 teams (Tracker NFR-1). Each item
 * waits on one or two items with a lower number, so the plan has no loop. The first 20% are
 * done.
 */
export function perfPlanLinks(count = 1000) {
  const items: Record<string, unknown> = {}
  for (let n = 1; n <= count; n++) {
    const median = PERF_MEDIANS[n % PERF_MEDIANS.length]!
    const blockers = new Set<number>()
    if (n > 1) blockers.add(Math.max(1, n - 1 - ((n * 7) % 13)))
    if (n > 6 && n % 3 === 0) blockers.add(n - 5 - (n % 5))
    items[`${PERF_PLAN}#WI-${n}`] = {
      title: `Work item ${n} of the perf plan`,
      issue: null,
      reqs: [],
      decisions: [],
      adrs: [],
      depends: [...blockers].sort((a, b) => a - b).map(blocker => `WI-${blocker}`),
      min: Math.max(1, median - 1),
      median,
      max: median * 2,
      team: PERF_TEAMS[n % PERF_TEAMS.length]!,
      state: n <= count / 5 ? 'done' : PERF_OPEN[n % PERF_OPEN.length]!,
    }
  }
  return {
    version: 2,
    tracker: { kind: 'linear', space: 'PERF', issueUrl: 'https://linear.app/workbench/issue/{id}' },
    issues: {},
    items,
    pages: {
      [PERF_PLAN]: {
        title: 'The perf plan',
        kind: 'prd',
        path: `docs/${PERF_PLAN}/index.html`,
        onePager: null,
        tracker: null,
      },
    },
  }
}
