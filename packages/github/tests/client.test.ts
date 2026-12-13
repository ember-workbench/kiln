import { describe, expect, it } from 'vitest'
import { createGitHubClient, GitHubError, GitHubErrorKind, Method } from '@kiln/github'
import { fakeFetch, json } from './fake-fetch.ts'

const RATE = { cost: 1, remaining: 4630, resetAt: '2026-12-04T21:00:00Z' }

describe('graphql', () => {
  it('posts the query and the variables to api.github.com with the token', async () => {
    const { fetch, calls } = fakeFetch(json({ data: { viewer: { login: 'joegaudet' } } }))
    const client = createGitHubClient({ fetch, token: () => 'ghu_one' })
    await client.graphql('query { viewer { login } }', { first: 2 })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('https://api.github.com/graphql')
    expect(calls[0]!.method).toBe('POST')
    expect(calls[0]!.headers['authorization']).toBe('Bearer ghu_one')
    expect(JSON.parse(calls[0]!.body!)).toEqual({
      query: 'query { viewer { login } }',
      variables: { first: 2 },
    })
  })

  it('moves rateLimit out of data', async () => {
    const { fetch } = fakeFetch(json({ data: { viewer: { login: 'a' }, rateLimit: RATE } }))
    const client = createGitHubClient({ fetch, token: () => 't' })
    const answer = await client.graphql<{ viewer: { login: string } }>('query { x }')
    expect(answer.data).toEqual({ viewer: { login: 'a' } })
    expect(answer.rateLimit).toEqual(RATE)
  })

  it('gives rateLimit null when the query did not ask for it', async () => {
    const { fetch } = fakeFetch(json({ data: { viewer: { login: 'a' } } }))
    const answer = await createGitHubClient({ fetch, token: () => 't' }).graphql('query { x }')
    expect(answer.rateLimit).toBeNull()
  })

  it('asks the token function at each call, so a refreshed token is used', async () => {
    const tokens = ['ghu_old', 'ghu_new']
    const { fetch, calls } = fakeFetch(json({ data: {} }), json({ data: {} }))
    const client = createGitHubClient({ fetch, token: async () => tokens.shift()! })
    await client.graphql('query { a }')
    await client.graphql('query { a }')
    expect(calls.map(c => c.headers['authorization'])).toEqual(['Bearer ghu_old', 'Bearer ghu_new'])
  })

  it('throws a graphql error with the message and the type of the first error', async () => {
    const { fetch } = fakeFetch(
      json({ data: null, errors: [{ type: 'NOT_FOUND', message: 'Could not resolve' }] }),
    )
    const error = await createGitHubClient({ fetch, token: () => 't' })
      .graphql('query { a }')
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(GitHubError)
    expect(error).toMatchObject({
      kind: GitHubErrorKind.GraphQL,
      type: 'NOT_FOUND',
      message: 'Could not resolve',
    })
  })

  it('throws an auth error on 401', async () => {
    const { fetch } = fakeFetch(json({ message: 'Bad credentials' }, 401))
    const error = await createGitHubClient({ fetch, token: () => 't' })
      .graphql('query { a }')
      .catch((e: unknown) => e)
    expect(error).toMatchObject({ kind: GitHubErrorKind.Auth, status: 401 })
  })

  it('throws a rate-limit error with the reset time when no request remains', async () => {
    const { fetch } = fakeFetch(
      json({ message: 'API rate limit exceeded' }, 403, {
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': '1796425200',
      }),
    )
    const error = await createGitHubClient({ fetch, token: () => 't' })
      .graphql('query { a }')
      .catch((e: unknown) => e)
    expect(error).toMatchObject({
      kind: GitHubErrorKind.RateLimit,
      status: 403,
      resetAt: '2026-12-04T23:00:00.000Z',
    })
  })

  it('gives the signal to fetch, and stops with its reason, not a network error (rebuild FR-9)', async () => {
    const { fetch, calls } = fakeFetch(new Promise<Response>(() => {}))
    const stop = new AbortController()
    const call = createGitHubClient({ fetch, token: () => 't' })
      .graphql('query { a }', {}, { signal: stop.signal })
      .catch((e: unknown) => e)
    await Promise.resolve()

    stop.abort(new DOMException('The PR frame opened another pull request.', 'AbortError'))

    const error = await call
    expect(calls[0]!.signal).toBe(stop.signal)
    expect(error).not.toBeInstanceOf(GitHubError)
    expect(error).toMatchObject({ name: 'AbortError' })
  })

  it('throws a network error when fetch fails', async () => {
    const { fetch } = fakeFetch(new TypeError('fetch failed'))
    const error = await createGitHubClient({ fetch, token: () => 't' })
      .graphql('query { a }')
      .catch((e: unknown) => e)
    expect(error).toMatchObject({ kind: GitHubErrorKind.Network })
  })
})

describe('rest', () => {
  it('sends the JSON media type and parses the answer', async () => {
    const { fetch, calls } = fakeFetch(json({ full_name: 'ember-workbench/kiln' }))
    const client = createGitHubClient({ fetch, token: () => 'ghu_one' })
    const answer = await client.rest<{ full_name: string }>(
      Method.Get,
      '/repos/ember-workbench/kiln',
    )
    expect(answer).toEqual({ status: 200, data: { full_name: 'ember-workbench/kiln' } })
    expect(calls[0]!.url).toBe('https://api.github.com/repos/ember-workbench/kiln')
    expect(calls[0]!.headers['accept']).toBe('application/vnd.github+json')
    expect(calls[0]!.headers['authorization']).toBe('Bearer ghu_one')
  })

  it('sends a body as JSON', async () => {
    const { fetch, calls } = fakeFetch(json({ status: 'pending' }, 202))
    const client = createGitHubClient({ fetch, token: () => 't' })
    const answer = await client.rest(Method.Put, '/repos/o/r/pulls/2/merge-async', {
      body: { merge_method: 'squash' },
    })
    expect(answer.status).toBe(202)
    expect(calls[0]!.method).toBe('PUT')
    expect(JSON.parse(calls[0]!.body!)).toEqual({ merge_method: 'squash' })
    expect(calls[0]!.headers['content-type']).toBe('application/json')
  })

  it('reads a file over 1 MB with the raw media type, as text', async () => {
    const { fetch, calls } = fakeFetch(new Response('<!doctype html>…', { status: 200 }))
    const client = createGitHubClient({ fetch, token: () => 't' })
    const answer = await client.rest(
      Method.Get,
      '/repos/o/r/contents/docs/index.html?ref=c0ffee1',
      {
        media: 'raw',
      },
    )
    expect(answer.data).toBe('<!doctype html>…')
    expect(calls[0]!.headers['accept']).toBe('application/vnd.github.raw+json')
  })

  it('refuses a path that does not start with a slash', async () => {
    const { fetch } = fakeFetch()
    const client = createGitHubClient({ fetch, token: () => 't' })
    await expect(client.rest(Method.Get, 'https://evil.example/x')).rejects.toThrow(/path/)
  })

  it('throws an http error with the status and the message of GitHub', async () => {
    const { fetch } = fakeFetch(json({ message: 'Not Found' }, 404))
    const error = await createGitHubClient({ fetch, token: () => 't' })
      .rest(Method.Get, '/repos/o/r')
      .catch((e: unknown) => e)
    expect(error).toMatchObject({ kind: GitHubErrorKind.Http, status: 404, message: 'Not Found' })
  })
})
