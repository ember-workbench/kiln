// The Linear client and the readers of the imports (Kiln Tracker FR-27, WI-24). Each test reads
// a recorded answer. No test calls Linear, Jira or GitHub.
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { StateCategory } from '@kiln/tracker'
import { Priority } from '@kiln/tracker-docs'
import {
  LinearClient,
  LinearError,
  linearHookOk,
  linearStates,
  openToken,
  sealToken,
} from '../src/linear.ts'
import { importedIssues } from '../src/imports.ts'
import { json } from './support.ts'

const answer = (name: string) =>
  JSON.parse(readFileSync(new URL(`./answers/${name}`, import.meta.url), 'utf8')) as unknown

/** A Linear client on recorded answers, and the requests that it sent. */
function client(...answers: unknown[]) {
  const sent: { url: string; auth: string | null; body: { query: string; variables: unknown } }[] =
    []
  const fetch = (async (url: string, init: RequestInit) => {
    sent.push({
      url,
      auth: new Headers(init.headers).get('authorization'),
      body: JSON.parse(String(init.body)),
    })
    return json(answers.shift())
  }) as typeof globalThis.fetch
  return { linear: new LinearClient('lin_api_test', { fetch }), sent }
}

const KEY = Buffer.alloc(32, 7).toString('base64')

describe('the Linear client', () => {
  it('reads the team and its workflow, with the key as the Authorization header', async () => {
    const { linear, sent } = client(answer('linear/team.json'))
    const team = await linear.team('9cfb482a-81e3-4154-b5b9-2c805e70a02d')
    expect(sent[0]!.url).toBe('https://api.linear.app/graphql')
    expect(sent[0]!.auth).toBe('lin_api_test')
    expect(team.key).toBe('ENG')
    expect(linearStates(team).map(s => [s.name, s.category])).toEqual([
      ['Backlog', StateCategory.Backlog],
      ['Todo', StateCategory.Todo],
      ['In Progress', StateCategory.Started],
      ['Done', StateCategory.Done],
      ['Canceled', StateCategory.Canceled],
    ])
  })

  it('reads each page of the issues of a team', async () => {
    const { linear, sent } = client(answer('linear/issues-1.json'), answer('linear/issues-2.json'))
    const issues = await linear.issues('9cfb482a-81e3-4154-b5b9-2c805e70a02d')
    expect(issues.map(i => i.key)).toEqual(['ENG-1', 'ENG-2', 'ENG-3'])
    expect(sent.map(s => (s.body.variables as { after: string | null }).after)).toEqual([
      null,
      'c2',
    ])
    expect(issues[0]).toMatchObject({
      id: '2174add1-f7c8-44e3-bbf3-2d60b5ea8bc9',
      category: StateCategory.Started,
      priority: Priority.High,
      assignee: 'dana',
      createdAt: Date.parse('2026-12-01T10:00:00.000Z'),
    })
    expect(issues[2]).toMatchObject({ priority: Priority.None })
    // Kiln does not read the estimate of Linear: it is in points (D3).
    expect(issues[0]).not.toHaveProperty('estimate')
  })

  it('sends an edit with issueUpdate, and reads the issue of the answer', async () => {
    const { linear, sent } = client(answer('linear/issue-update.json'))
    const issue = await linear.update('2174add1-f7c8-44e3-bbf3-2d60b5ea8bc9', {
      title: 'Mirror the Linear team',
    })
    expect(sent[0]!.body.query).toContain('issueUpdate(id: $id, input: $input)')
    expect(sent[0]!.body.variables).toEqual({
      id: '2174add1-f7c8-44e3-bbf3-2d60b5ea8bc9',
      input: { title: 'Mirror the Linear team' },
    })
    expect(issue.title).toBe('Mirror the Linear team')
    expect(sent[0]!.body.query).not.toContain('estimate')
  })

  it('gives the message of a GraphQL error, never the key', async () => {
    const { linear } = client(answer('linear/errors.json'))
    const error = await linear.team('x').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LinearError)
    expect((error as Error).message).toBe('Linear: Authentication required, not authenticated')
  })
})

describe('the webhook of Linear', () => {
  const body = JSON.stringify({ ...(answer('linear/webhook-issue-update.json') as object) })
  const sign = (text: string, secret = 'whsec') =>
    createHmac('sha256', secret).update(text).digest('hex')

  it('passes with the HMAC SHA-256 of the raw body in hex', () => {
    expect(linearHookOk(body, sign(body), 'whsec')).toBe(true)
  })

  it('refuses another secret, no header or no secret', () => {
    expect(linearHookOk(body, sign(body, 'other'), 'whsec')).toBe(false)
    expect(linearHookOk(body, undefined, 'whsec')).toBe(false)
    expect(linearHookOk(body, sign(body), undefined)).toBe(false)
    expect(linearHookOk(body, 'zz', 'whsec')).toBe(false)
  })
})

describe('the sealed Linear key', () => {
  it('opens with the key of the server only', () => {
    const sealed = sealToken('lin_api_test', KEY)
    expect(sealed).not.toContain('lin_api_test')
    expect(openToken(sealed, KEY)).toBe('lin_api_test')
    expect(() => openToken(sealed, Buffer.alloc(32, 8).toString('base64'))).toThrow()
  })

  it('opens the values that a server sealed before', () => {
    // `sealToken` of 97e5cfb sealed them with KEY.
    for (const [token, sealed] of [
      ['lin_api_test', '+bLiWHqzaj1KpINZ.R8FHC4HhrQDbR07X1UCE2A==.Jv9A1EOCaDgc5nmV'],
      ['whsec_main', 'ay3qhYo9zHt1hbih.NZ9qWWk9UWhSyEPQRvrjKw==.t0+3im2+ErAqYg=='],
      ['', 'VCQmBKi6UNA+bFlZ.ARI2Uur0LhIwys+PqSO60Q==.'],
      ['Schlüssel ✓ 🔑', 'zXXWjjUnAAGRufdX.+Qo5WNZcwQ+EdHU8zTxT9Q==.HnxzgxMwy3csJS0OXzKLIipvMA=='],
    ] as const)
      expect(openToken(sealed, KEY)).toBe(token)
  })

  it('reads an IV of 12 bytes and a tag of 16 bytes only', () => {
    const [iv, tag, data] = sealToken('lin_api_test', KEY)
      .split('.')
      .map(part => Buffer.from(part, 'base64'))
    const open = (parts: Buffer[]) =>
      openToken(parts.map(part => part.toString('base64')).join('.'), KEY)
    expect(open([iv!, tag!, data!])).toBe('lin_api_test')
    const long = Buffer.concat([tag!, tag!])
    for (const size of [0, 4, 8, 12, 13, 14, 15, 17])
      expect(() => open([iv!, long.subarray(0, size), data!])).toThrow(/tag of 16 bytes/)
    for (const size of [0, 8, 11, 13, 16])
      expect(() => open([long.subarray(0, size), tag!, data!])).toThrow(/IV of 12 bytes/)
    expect(() => openToken('', KEY)).toThrow(/IV of 12 bytes/)
  })

  it('refuses a key that is not 32 bytes', () => {
    expect(() => sealToken('lin_api_test', 'c2hvcnQ=')).toThrow(/32 bytes/)
  })
})

describe('the readers of an import', () => {
  it('reads a search page of Jira', () => {
    const issues = importedIssues('jira', [answer('jira-search.json')])
    expect(issues.map(i => [i.key, i.category, i.priority, i.assignee])).toEqual([
      ['PROJ-7', StateCategory.Started, Priority.High, 'Dana Okafor'],
      ['PROJ-8', StateCategory.Todo, Priority.None, null],
    ])
  })

  it('reads the issues of GitHub, with no pull request', () => {
    const issues = importedIssues('github', [answer('github-issues.json')])
    expect(issues.map(i => [i.key, i.category, i.assignee])).toEqual([
      ['joegaudet/kiln#12', StateCategory.Backlog, 'joegaudet'],
      ['joegaudet/kiln#14', StateCategory.Canceled, null],
    ])
  })

  it('reads the pages of the issues of a Linear team', () => {
    const issues = importedIssues('linear', [
      answer('linear/issues-1.json'),
      answer('linear/issues-2.json'),
    ])
    expect(issues.map(i => i.key)).toEqual(['ENG-1', 'ENG-2', 'ENG-3'])
  })

  it('refuses a page that it cannot read', () => {
    expect(() => importedIssues('jira', [{ issues: [{ key: 'PROJ-1' }] }])).toThrow()
  })
})
