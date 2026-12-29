import { describe, expect, it } from 'vitest'
import { GitHubError, GitHubErrorKind, UnreadableAnswer } from '@kiln/github'
import {
  FakeHost,
  firstListAnswer,
  listAnswer,
  listNode,
  restackAnswer,
  stack12Nodes,
} from '@kiln/host'
import { ChecksSignal, loadList, NO_STACK_DATA, RestackSignal, type LoadedList } from '@kiln/stacks'

function hostWith(nodes = stack12Nodes(), behindBy: Record<string, number> = {}) {
  return new FakeHost()
    .respond('KilnList', listAnswer(nodes))
    .respond('KilnRestack', restackAnswer(behindBy))
}

const graphqlOf = (host: FakeHost, account = 'joegaudet') => {
  return (query: string, variables: Record<string, unknown>) =>
    host.github.graphql(query, variables, account)
}

describe('loadList', () => {
  it('reads the list, then the restack need, and groups stack #12 top first (FR-5)', async () => {
    const host = hostWith(stack12Nodes(), { 'virtual/port-tests': 3 })

    const list = await loadList(graphqlOf(host), 'created')

    expect(host.calls.map(c => c.operation)).toEqual(['KilnList', 'KilnRestack'])
    expect(host.calls[0]!.variables).toEqual({
      search: 'is:pr is:open archived:false author:@me',
      reviews: 'is:pr is:open archived:false review-requested:@me',
      inbox: 'is:pr is:open archived:false involves:@me -author:@me',
      first: 50,
      after: null,
    })
    expect(list.login).toBe('joegaudet')
    expect(list.groups).toHaveLength(1)
    const [group] = list.groups
    expect(group!.label).toBe('Stack #12')
    expect(group!.members.map(m => m.pr.number)).toEqual([231, 229, 226, 224])
    expect(group!.members.find(m => m.pr.number === 226)!.signals.restack.word).toBe(
      'Needs restack',
    )
    expect(group!.mergeLine).toBe(224)
    expect(list.notice).toBeNull()
    expect(list.more).toBe(false)
  })

  it('asks for the review requests of the account with the review-requested search', async () => {
    const host = hostWith()

    await loadList(graphqlOf(host, 'jg-review'), 'review-requests')

    expect(host.calls[0]!.variables.search).toBe(
      'is:pr is:open archived:false review-requested:@me',
    )
    expect(host.calls.every(c => c.account === 'jg-review')).toBe(true)
  })

  // The count of the review requests is the badge of Review requests in the bar (board Bar).
  it('gives the count of the review requests of the account with each list', async () => {
    const host = new FakeHost()
      .respond('KilnList', listAnswer(stack12Nodes(), { reviews: 2 }))
      .respond('KilnRestack', restackAnswer())

    const list = await loadList(graphqlOf(host), 'created')

    expect(list.reviewRequests).toBe(2)
  })

  // The count of the Inbox is the badge of Inbox in the sidebar (board Sidebar, DEC-4).
  it('gives the count of the Inbox of the account with each list', async () => {
    const host = new FakeHost()
      .respond('KilnList', listAnswer(stack12Nodes(), { inbox: 3 }))
      .respond('KilnRestack', restackAnswer())

    const list = await loadList(graphqlOf(host), 'created')

    expect(host.calls[0]!.variables.inbox).toBe(
      'is:pr is:open archived:false involves:@me -author:@me',
    )
    expect(list.inbox).toBe(3)
  })

  it('asks the restack need of each pull request on its own repo, base and head', async () => {
    const host = hostWith()

    await loadList(graphqlOf(host), 'created')

    const variables = host.calls[1]!.variables
    expect(variables).toMatchObject({
      o0: 'joegaudet',
      n0: 'ember-lattice',
      b0: 'refs/heads/virtual/measure',
      h0: 'virtual/pinning',
    })
    expect(Object.keys(variables).filter(k => k.startsWith('h'))).toHaveLength(4)
  })

  it('leaves a fork out of the restack query, and its restack is unknown', async () => {
    const fork = listNode({ number: 7, isCrossRepository: true })
    const host = hostWith([fork])

    const list = await loadList(graphqlOf(host), 'created')

    expect(host.calls.map(c => c.operation)).toEqual(['KilnList'])
    expect(list.groups[0]!.members[0]!.signals.restack.word).toBe('Restack unknown')
  })

  it('sends no restack query for an empty list', async () => {
    const host = hostWith([])

    const list = await loadList(graphqlOf(host), 'created')

    expect(host.calls.map(c => c.operation)).toEqual(['KilnList'])
    expect(list.groups).toEqual([])
  })

  it('passes the notice of a list with no stack data', async () => {
    const nodes = stack12Nodes().map(node => {
      const { stack: _stack, stackEntry: _entry, ...rest } = node
      return rest as typeof node
    })
    const host = hostWith(nodes)

    const list = await loadList(graphqlOf(host), 'created')

    expect(list.notice).toBe(NO_STACK_DATA)
    expect(list.groups[0]!.label).toBe('Branch chain')
  })

  it('tells when the search has more pull requests than one page', async () => {
    const host = new FakeHost()
      .respond('KilnList', listAnswer(stack12Nodes(), { hasNextPage: true }))
      .respond('KilnRestack', restackAnswer())

    const list = await loadList(graphqlOf(host), 'created')

    expect(list.more).toBe(true)
  })

  it('gives the rest of the points from the last answer (NFR-6)', async () => {
    const list = await loadList(graphqlOf(hostWith()), 'created')

    expect(list.rateLimit).toEqual({ cost: 1, remaining: 4989, resetAt: '2026-12-04T21:00:00Z' })
  })

  it('passes a GitHub error of the list query to the caller', async () => {
    const host = new FakeHost().respond(
      'KilnList',
      new GitHubError(GitHubErrorKind.Auth, 'Bad credentials', { status: 401 }),
    )

    await expect(loadList(graphqlOf(host), 'created')).rejects.toThrow('Bad credentials')
  })
  it('leaves out a pull request that Kiln cannot read, and tells how many (rebuild WI-6)', async () => {
    const nodes = Array.from({ length: 100 }, (_, i) => listNode({ number: 1000 + i }))
    const { headRefName: _head, ...noHead } = nodes[40]!
    nodes[40] = noHead as (typeof nodes)[number]
    const host = hostWith(nodes)

    const list = await loadList(graphqlOf(host), 'created')

    const numbers = list.groups.flatMap(group => group.members.map(m => m.pr.number))
    expect(numbers).toHaveLength(99)
    expect(numbers).not.toContain(1040)
    expect(list.unreadable).toBe(1)
    expect(list.notice).toBe('Kiln could not read 1 pull request of this list.')
  })

  it('adds the count of the bad pull requests to the notice of a list with no stack data', async () => {
    const nodes = stack12Nodes().map(node => ({ ...node, stack: undefined, stackEntry: undefined }))
    nodes.push({ ...listNode({ number: 300 }), title: 7 } as unknown as (typeof nodes)[number])
    nodes.push({
      ...listNode({ number: 301 }),
      repository: null,
    } as unknown as (typeof nodes)[number])
    const host = hostWith(nodes)

    const list = await loadList(graphqlOf(host), 'created')

    expect(list.unreadable).toBe(2)
    expect(list.notice).toBe(`${NO_STACK_DATA} Kiln could not read 2 pull requests of this list.`)
  })

  it('refuses an answer that has no viewer', async () => {
    const answer = listAnswer(stack12Nodes())
    const host = new FakeHost().respond('KilnList', {
      ...answer,
      data: { ...answer.data, viewer: null },
    })

    await expect(loadList(graphqlOf(host), 'created')).rejects.toThrow(UnreadableAnswer)
  })

  it('keeps a search result that is not a pull request out of the list, with no notice', async () => {
    const nodes = [...stack12Nodes(), {}] as Parameters<typeof listAnswer>[0]
    const host = hostWith(nodes)

    const list = await loadList(graphqlOf(host), 'created')

    expect(list.unreadable).toBe(0)
    expect(list.notice).toBeNull()
  })
})

// A first visit has no list to show. The full query takes 5 to 6 seconds for 50 pull requests, so
// a fast query gives the rows after 2 seconds, and the full answer completes them.
describe('loadList with the first rows', () => {
  it('gives the rows of the fast query while the full query runs', async () => {
    const host = hostWith().respond('KilnFirstList', firstListAnswer(stack12Nodes()))
    const release = host.hold('KilnList')
    const rows: LoadedList[] = []

    const loading = loadList(graphqlOf(host), 'created', list => rows.push(list))
    await expect.poll(() => rows.length).toBe(1)

    const members = rows[0]!.groups[0]!.members
    expect(rows[0]!.groups[0]!.label).toBe('Stack #12')
    expect(members.map(m => m.pr.number)).toEqual([231, 229, 226, 224])
    // Kiln does not say "No checks" or "Up to date" before GitHub answers.
    expect(new Set(members.map(m => m.signals.checks))).toEqual(new Set([ChecksSignal.Unknown]))
    expect(new Set(members.map(m => m.signals.restack))).toEqual(new Set([RestackSignal.Unknown]))
    expect(members.some(m => m.green)).toBe(false)

    release()
    const full = await loading
    expect(full.groups[0]!.members[0]!.signals.checks).not.toBe(ChecksSignal.Unknown)
    expect(rows).toHaveLength(1)
  })

  it('reads the restack need from the first rows, so it does not wait for the full query', async () => {
    const host = hostWith(stack12Nodes(), { 'virtual/port-tests': 3 }).respond(
      'KilnFirstList',
      firstListAnswer(stack12Nodes()),
    )
    const release = host.hold('KilnList')
    const operations = () => host.calls.map(c => c.operation)

    const loading = loadList(graphqlOf(host), 'created', () => undefined)
    await expect.poll(operations).toEqual(['KilnList', 'KilnFirstList', 'KilnRestack'])
    release()
    const full = await loading

    expect(operations()).toHaveLength(3)
    expect(full.groups[0]!.members.find(m => m.pr.number === 226)!.pr.behindBy).toBe(3)
  })

  it('reads the restack need again when the full query has other pull requests', async () => {
    const host = hostWith([...stack12Nodes(), listNode({ number: 41 })]).respond(
      'KilnFirstList',
      firstListAnswer(stack12Nodes()),
    )
    const release = host.hold('KilnList')
    const restacks = () => host.calls.filter(c => c.operation === 'KilnRestack').length

    const loading = loadList(graphqlOf(host), 'created', () => undefined)
    await expect.poll(restacks).toBe(1)
    release()
    await loading

    expect(restacks()).toBe(2)
  })

  it('gives no first rows after the full list', async () => {
    const host = hostWith().respond('KilnFirstList', firstListAnswer(stack12Nodes()))
    const release = host.hold('KilnFirstList')
    const rows: LoadedList[] = []

    await loadList(graphqlOf(host), 'created', list => rows.push(list))
    release()
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(rows).toEqual([])
  })

  it('gives the full list when the fast query fails', async () => {
    const host = hostWith().respond('KilnFirstList', new Error('GitHub did not answer'))

    const list = await loadList(graphqlOf(host), 'created', () => undefined)

    expect(list.groups).toHaveLength(1)
  })
})
