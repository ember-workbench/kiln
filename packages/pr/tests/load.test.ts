import { describe, expect, it } from 'vitest'
import { FakeHost, files226, jobLog, prAnswer, prNode, prRest, FAILED_JOB } from '@kiln/host'
import {
  GitHubError,
  GitHubErrorKind,
  UnreadableAnswer,
  type FileNode,
  type Method,
  type RestOptions,
  type TimelineNode,
} from '@kiln/github'
import {
  CannotRead,
  fromPrNode,
  loadCommitFiles,
  loadJobLog,
  loadPr,
  loadPullFiles,
  unreadableText,
} from '@kiln/pr'

function ports(host: FakeHost, account = 'joegaudet') {
  return {
    graphql: (query: string, variables: Record<string, unknown>) =>
      host.github.graphql(query, variables, account),
    rest: (method: Method, path: string, options: RestOptions) =>
      host.github.rest(method, path, options, account),
  }
}

function withRest(host: FakeHost): FakeHost {
  for (const [operation, answer] of prRest()) host.respond(operation, answer)
  return host
}

describe('loadPr (FR-9, NFR-6)', () => {
  it('reads one pull request with one query, and gives the points that remain', async () => {
    const host = new FakeHost().respond('KilnPr', prAnswer())

    const { frame, rateLimit } = await loadPr(
      ports(host).graphql,
      'ember-workbench/ember-lattice',
      226,
    )

    expect(host.calls.map(call => [call.operation, call.variables])).toEqual([
      ['KilnPr', { owner: 'joegaudet', name: 'ember-lattice', number: 226 }],
    ])
    expect(frame.pr.number).toBe(226)
    expect(rateLimit).toEqual({ cost: 2, remaining: 4980, resetAt: '2026-12-04T21:00:00Z' })
  })

  it('gives the signal of the read to the GraphQL port, so a new open stops it (rebuild FR-9)', async () => {
    const host = new FakeHost().respond('KilnPr', prAnswer())
    const signals: (AbortSignal | undefined)[] = []
    const stop = new AbortController()

    await loadPr(
      (query, variables, signal) => {
        signals.push(signal)
        return ports(host).graphql(query, variables)
      },
      'ember-workbench/ember-lattice',
      226,
      { signal: stop.signal },
    )

    expect(signals).toEqual([stop.signal])
  })

  it('names the account that cannot read the pull request', async () => {
    const host = new FakeHost().respond(
      'KilnPr',
      new GitHubError(
        GitHubErrorKind.GraphQL,
        "Could not resolve to a Repository with the name 'joegaudet/secret'.",
        {
          type: 'NOT_FOUND',
        },
      ),
    )

    await expect(loadPr(ports(host, 'jg-review').graphql, 'joegaudet/secret', 1)).rejects.toThrow(
      CannotRead,
    )
  })
})

describe('loadPr with parts that Kiln cannot read (rebuild WI-6)', () => {
  it('leaves out a timeline item of an unknown type and a file with no path, and counts them', async () => {
    const node = prNode(226)
    const pinned = { __typename: 'PinnedEvent', createdAt: '2026-12-04T10:00:00Z' }
    const host = new FakeHost().respond(
      'KilnPr',
      prAnswer({
        226: {
          timelineItems: {
            totalCount: 9,
            nodes: [...node.timelineItems.nodes, pinned as unknown as TimelineNode],
          },
          files: {
            totalCount: node.files.totalCount,
            nodes: [{ additions: 1 } as unknown as FileNode, ...node.files.nodes.slice(1)],
          },
        },
      }),
    )

    const { frame } = await loadPr(ports(host).graphql, 'ember-workbench/ember-lattice', 226)
    const whole = fromPrNode(prNode(226), 'joegaudet')

    expect(frame.timeline).toEqual(whole.timeline)
    expect(frame.files).toEqual(whole.files.slice(1))
    expect(frame.unreadable).toBe(2)
    expect(unreadableText(frame.unreadable)).toBe(
      'Kiln could not read 2 parts of this pull request.',
    )
  })

  it('reads a whole pull request with no notice', async () => {
    const host = new FakeHost().respond('KilnPr', prAnswer())

    const { frame } = await loadPr(ports(host).graphql, 'ember-workbench/ember-lattice', 226)

    expect(frame.unreadable).toBe(0)
    expect(unreadableText(frame.unreadable)).toBeNull()
  })

  it('names the account that cannot read an answer with no viewer', async () => {
    const host = new FakeHost().respond('KilnPr', () => ({
      data: { viewer: null, repository: { pullRequest: prNode(226) } },
      rateLimit: null,
    }))

    await expect(loadPr(ports(host).graphql, 'ember-workbench/ember-lattice', 226)).rejects.toThrow(
      UnreadableAnswer,
    )
  })
})

describe('the REST reads', () => {
  it('reads the files of a pull request, a page of 100 at a time', async () => {
    const host = withRest(new FakeHost())

    const files = await loadPullFiles(ports(host).rest, 'ember-workbench/ember-lattice', 226)

    expect(files).toEqual(files226())
    expect(host.calls.map(call => call.operation)).toEqual([
      'GET /repos/ember-workbench/ember-lattice/pulls/226/files?per_page=100&page=1',
    ])
  })

  it('reads the next page when a page has 100 files', async () => {
    const page = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ ...files226()[0]!, filename: `f${i}` }))
    const host = new FakeHost()
      .respond('GET /repos/o/r/pulls/1/files?per_page=100&page=1', { data: page(100) } as never)
      .respond('GET /repos/o/r/pulls/1/files?per_page=100&page=2', { data: page(3) } as never)

    expect(await loadPullFiles(ports(host).rest, 'o/r', 1)).toHaveLength(103)
  })

  it('reads the files of one commit', async () => {
    const host = new FakeHost().respond('GET /repos/o/r/commits/abc', {
      data: { sha: 'abc', files: files226().slice(0, 2) },
    } as never)

    expect(await loadCommitFiles(ports(host).rest, 'o/r', 'abc')).toHaveLength(2)
  })

  it('reads the log of a job as text, and gives its last 200 lines', async () => {
    const host = withRest(new FakeHost())

    const lines = await loadJobLog(ports(host).rest, 'ember-workbench/ember-lattice', FAILED_JOB)

    expect(lines).toHaveLength(200)
    expect(lines.at(-1)).toBe('##[error]Process completed with exit code 1.')
    expect(jobLog()).toContain('\r\n')
  })
})
