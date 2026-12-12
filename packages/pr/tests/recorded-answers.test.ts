import { describe, expect, it } from 'vitest'
import { ListAnswerValue, PrAnswerValue, readValue } from '@kiln/github'
import {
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
  LinksFileV2Value,
  LinksFileValue,
  TreeLaddersValue,
  parseLinks,
  plansOf,
  workItemsOf,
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
