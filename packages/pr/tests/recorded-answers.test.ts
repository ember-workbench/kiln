import { describe, expect, it } from 'vitest'
import { ListAnswerValue, PrAnswerValue, readValue } from '@kiln/github'
import type { DiffEntry } from '@kiln/github'
import {
  demoDocs,
  demoListNodes,
  demoPrAnswer,
  demoPrRest,
  latticeLinks,
  latticeLinksV2,
  latticeLinksV2With,
  listAnswer,
  listNode,
  perfListNodes,
  perfPlanLinks,
  prAnswer,
  skillsawTree,
  stack12Nodes,
} from '@kiln/host'
import {
  knownKeys,
  LinksFileV2Value,
  LinksFileValue,
  TreeLaddersValue,
  parseLinks,
  plansOf,
  prLinks,
  repoDocs,
  workItemsOf,
  type RepoLinks,
} from '@kiln/stacks'

// Each recorded answer of the tests and the stories reads as a value with no dropped node
// (rebuild WI-6). A change of a value class that refuses a real answer fails here first.
describe('the recorded answers of GitHub', () => {
  const lists = {
    'stack #12': stack12Nodes(),
    'a single pull request': [listNode({ number: 7 })],
    'the 100 pull requests of NFR-5': perfListNodes(),
    'a list with no stack data': stack12Nodes().map(node => ({
      ...node,
      stack: undefined,
      stackEntry: undefined,
    })),
  }

  for (const [name, nodes] of Object.entries(lists)) {
    it(`reads the list answer of ${name}`, () => {
      const { value, dropped } = readValue(ListAnswerValue, listAnswer(nodes).data)

      expect(dropped).toEqual([])
      expect(value.search.nodes).toHaveLength(nodes.length)
    })
  }

  for (const number of [224, 226, 229, 231]) {
    it(`reads the PR answer of #${number}`, () => {
      const { value, dropped } = readValue(PrAnswerValue, prAnswer()({ number }).data)

      expect(dropped).toEqual([])
      expect(value.repository?.pullRequest?.number).toBe(number)
    })
  }

  it('reads the ladders of the recorded tree.json of skillsaw (FR-13)', () => {
    const { value, dropped } = readValue(TreeLaddersValue, skillsawTree())

    expect(dropped).toEqual([])
    expect(Object.keys(value.artifacts ?? {})).toEqual(['polish/feat-design-skill'])
  })

  it('reads links.json of the Lattice knowledge base', () => {
    const { value, dropped } = readValue(LinksFileValue, latticeLinks())

    expect(dropped).toEqual([])
    expect(Object.keys(value.items)).toHaveLength(2)
    expect(Object.keys(value.pages)).toHaveLength(3)
  })

  it('reads links.json version 2 of the Lattice knowledge base (Tracker FR-7)', () => {
    const { value, dropped } = readValue(LinksFileV2Value, latticeLinksV2())

    expect(dropped).toEqual([])
    expect(Object.keys(value.items)).toHaveLength(13)
    expect(Object.keys(value.pages)).toHaveLength(4)
  })

  it('reads the template plan with a change to one work item, for the stories', () => {
    const links = latticeLinksV2With({ 'WI-9': { min: null, median: 0, max: null } })

    expect(readValue(LinksFileV2Value, links).dropped).toEqual([])
    const items = workItemsOf(
      parseLinks(JSON.stringify(links)),
      'prd/2026-12-04-template-configuration',
    )
    expect(items.find(item => item.id === 'WI-9')!.estimate).toBeNull()
    expect(() => latticeLinksV2With({ 'WI-99': {} })).toThrow('The template plan has no WI-99')
  })

  it('reads the plan of 1,000 work items of the perf story (Tracker NFR-1), with no loop', () => {
    const links = perfPlanLinks()

    expect(readValue(LinksFileV2Value, links).dropped).toEqual([])
    const file = parseLinks(JSON.stringify(links))
    expect(plansOf(file)).toEqual([
      {
        key: 'prd/2026-12-06-perf-plan',
        folder: '2026-12-06-perf-plan',
        title: 'The perf plan',
        items: 1000,
        estimated: true,
      },
    ])
    const items = workItemsOf(file, 'prd/2026-12-06-perf-plan')
    const number = (id: string) => Number(id.slice('WI-'.length))
    // Each item waits only on items with a lower number, so the plan has no loop.
    expect(
      items.every(item => item.blockers.every(blocker => number(blocker) < number(item.id))),
    ).toBe(true)
    expect(new Set(items.map(item => item.team)).size).toBe(5)
    expect(items.filter(item => item.state === 'done')).toHaveLength(200)
  })
})

// Three-pane plan TP-11: each pull request of the demo has complete recorded data, so no page of
// the demo shows an empty description, an empty tab or a plan with no issue.
describe('the recorded data of each pull request of the demo', () => {
  const nodes = demoListNodes()
  const answer = demoPrAnswer()
  const rest = new Map(demoPrRest())
  const repos = Object.entries(demoDocs()).map(([repo, files]): [string, RepoLinks] => [
    repo,
    {
      state: 'ok',
      docs: repoDocs({
        folder: 'docs',
        links: parseLinks(files['docs/links.json']!),
        tree: files['docs/tree.json'] ?? null,
        config: files['.skillsaw/config.json'] ?? null,
      }),
    },
  ])
  const keys = knownKeys(repos.map(([, links]) => links))

  it('has each pull request of the sidebar', () => {
    expect(nodes.map(node => `${node.repository.nameWithOwner}#${node.number}`)).toEqual([
      'joegaudet/ember-lattice#231',
      'joegaudet/ember-lattice#229',
      'joegaudet/ember-lattice#226',
      'joegaudet/ember-lattice#224',
      'joegaudet/kiln#18',
      'joegaudet/kiln#17',
      'joegaudet/harnessed#145',
      'joegaudet/harnessed#144',
      'joegaudet/harnessed#142',
      'joegaudet/harnessed#141',
      'joegaudet/harnessed#147',
    ])
  })

  for (const node of demoListNodes()) {
    const repo = node.repository.nameWithOwner
    const [owner, name] = repo.split('/')
    it(`has complete data for ${repo}#${node.number}`, () => {
      const read = readValue(PrAnswerValue, answer({ owner, name, number: node.number }).data)
      expect(read.dropped).toEqual([])
      const pr = read.value.repository!.pullRequest!
      expect(pr.number).toBe(node.number)
      expect(node.body.trim()).not.toBe('')
      expect(pr.bodyHTML.trim()).not.toBe('')
      expect(pr.commits.totalCount).toBeGreaterThan(0)
      expect(pr.files.nodes.length).toBeGreaterThan(0)
      expect(pr.changedFiles).toBe(pr.files.nodes.length)
      const sum = (key: 'additions' | 'deletions') =>
        pr.files.nodes.reduce((total, file) => total + file[key], 0)
      expect([pr.additions, pr.deletions]).toEqual([sum('additions'), sum('deletions')])
      expect([node.additions, node.deletions]).toEqual([pr.additions, pr.deletions])
      expect(pr.isDraft).toBe(node.isDraft)

      // The checks agree with the signal of the list.
      const runs = pr.statusCheckRollup!.contexts.nodes.flatMap(n =>
        n.__typename === 'CheckRun' ? [n] : [],
      )
      const listed = node.statusCheckRollup!
      expect(runs).toHaveLength(listed.contexts.checkRunCount)
      expect(pr.statusCheckRollup!.state).toBe(listed.state)
      const failed = runs.filter(run => run.conclusion === 'FAILURE').length
      const running = runs.filter(run => run.conclusion === null).length
      if (listed.state === 'FAILURE') expect(failed).toBeGreaterThan(0)
      if (listed.state === 'PENDING') expect([failed, running > 0]).toEqual([0, true])
      if (listed.state === 'SUCCESS') expect([failed, running]).toEqual([0, 0])
      for (const run of runs) expect(run.detailsUrl).toContain(`github.com/${repo}/`)

      // The REST answer of the files has a patch for each file of the PR answer.
      const files = rest.get(`GET /repos/${repo}/pulls/${node.number}/files?per_page=100&page=1`)
      const entries = files!.data as DiffEntry[]
      expect(entries.map(entry => entry.filename)).toEqual(pr.files.nodes.map(file => file.path))
      for (const entry of entries) expect(entry.blob_url).toContain(`github.com/${repo}/blob/`)
      // Each failed job has its log.
      for (const run of runs.filter(r => r.conclusion === 'FAILURE'))
        expect(rest.has(`GET /repos/${repo}/actions/jobs/${run.databaseId}/logs`)).toBe(true)

      // The plan link: the issue is a work item of a plan of the knowledge base of the repo.
      const links = prLinks(
        { repo, head: node.headRefName, title: node.title, body: node.body },
        repos.find(([r]) => r === repo)?.[1],
        keys,
      )
      expect(links?.issue).not.toBeNull()
      expect(links?.items.length).toBeGreaterThan(0)
    })
  }
})
