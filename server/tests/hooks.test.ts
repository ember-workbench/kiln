// POST /hooks/github: pull requests move issues (Kiln Tracker FR-15, WI-15). The payloads are
// the `pull_request` webhook of GitHub, in the shape of the schemas `webhook-pull-request-opened`
// and `webhook-pull-request-closed` of @octokit/openapi 24.0.0.
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryServerBus, type BusMessage } from '@dovetail-ts/server'
import { PostgresDocPersistence } from '@dovetail-ts/server/postgres'
import { GitHubOrgError } from '@benchdog-ts/authz'
import { PostgresKeyLedger, type KilnDatabase } from '@kiln/db'
import {
  Backing,
  ActorKind,
  PullRequestStep,
  TeamDoc,
  TEAM_DOC,
  type Author,
} from '@kiln/tracker-docs'
import { createApp } from '../src/app.ts'
import { pullRequestMove } from '../src/hooks.ts'
import { loadDoc, Tracker, WORKSPACE } from '../src/tracker.ts'
import { ENV, migratedDatabase, serverDeps, T0, testGrants } from './support.ts'

const SECRET = 'It is a secret of the Kiln GitHub App'
const ROOM = 'team:KLN'
/** The owner of the repo of the recorded payloads. */
const ORG = 'joegaudet'
const ana: Author = { actor: { kind: ActorKind.Person, id: 'ana' }, at: T0, origin: 'ana' }
const ESTIMATE = { min: 3, median: 5, max: 8 }
const ID = [1, 2, 3, 4].map(n => `00000000-0000-4000-8000-00000000000${n}`)

const answer = (name: string) =>
  JSON.parse(readFileSync(new URL(`./answers/${name}.json`, import.meta.url), 'utf8')) as {
    action: string
    pull_request: Record<string, unknown> & {
      head: { ref: string; repo: { full_name: string } | null }
      base: { ref: string }
      user: { login: string } | null
    }
    repository: Record<string, unknown>
  }

type Payload = ReturnType<typeof answer>

/** A payload of the recorded answer, with other parts of the pull request. */
function payload(
  name: 'pull-request-opened' | 'pull-request-closed',
  pr: {
    number?: number
    branch?: string
    base?: string
    title?: string
    body?: string
    merged?: boolean
    action?: string
    repo?: string
    /** The repo of the branch. With no value, the repo of the pull request. */
    from?: string | null
    author?: string | null
    association?: string
  } = {},
): Payload {
  const body = answer(name)
  const p = body.pull_request
  if (pr.action !== undefined) body.action = pr.action
  if (pr.repo !== undefined) body.repository.full_name = pr.repo
  const from = pr.from === undefined ? String(body.repository.full_name) : pr.from
  p.head.repo = from === null ? null : { ...p.head.repo, full_name: from }
  if (pr.author !== undefined) p.user = pr.author === null ? null : { login: pr.author }
  if (pr.association !== undefined) p.author_association = pr.association
  if (pr.body !== undefined) p.body = pr.body
  if (pr.number !== undefined) p.number = pr.number
  if (pr.branch !== undefined) p.head.ref = pr.branch
  if (pr.base !== undefined) p.base.ref = pr.base
  if (pr.title !== undefined) p.title = pr.title
  if (pr.merged === false) Object.assign(p, { merged: false, merged_at: null })
  return body
}

/** The signature of GitHub: an HMAC SHA-256 of the body, in hex, after `sha256=`. */
const sign = (body: string, secret = SECRET) =>
  `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`

function hook(body: unknown, options: { event?: string; signature?: string | null } = {}) {
  const text = JSON.stringify(body)
  const signature = options.signature === undefined ? sign(text) : options.signature
  return new Request('https://kiln-server.vercel.app/hooks/github', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-github-event': options.event ?? 'pull_request',
      'x-github-delivery': '72d3162e-cc78-11e3-81ab-4c9367dc0958',
      ...(signature ? { 'x-hub-signature-256': signature } : {}),
    },
    body: text,
  })
}

describe('POST /hooks/github', () => {
  let db: KilnDatabase
  let docs: PostgresDocPersistence
  let published: BusMessage[]
  let logs: string[]
  let tracker: Tracker

  beforeEach(async () => {
    const database = await migratedDatabase()
    db = database.db
    docs = new PostgresDocPersistence(database.pglite)
    const bus = new MemoryServerBus()
    published = []
    bus.subscribe(message => void published.push(message))
    logs = []
    tracker = new Tracker({
      grants: testGrants(),
      db,
      docs,
      bus,
      now: () => T0,
      log: line => void logs.push(line),
    })
    // The team KLN: KLN-1 to KLN-3 in progress with an estimate, KLN-4 in Triage with none.
    const handle = await loadDoc(docs, ROOM, TEAM_DOC)
    const doc = new TeamDoc(handle)
    doc.createTeam({ name: 'Kiln' }, ana)
    for (const id of ID.slice(0, 3))
      doc.createIssue(
        { id, title: `Issue ${id.at(-1)}`, state: 'started', estimate: ESTIMATE },
        ana,
      )
    doc.createIssue({ id: ID[3], title: 'No estimate' }, ana)
    await tracker.docs.append(ROOM, TEAM_DOC, Buffer.from(handle.encodeUpdate()).toString('base64'))
    handle.destroy()
    await tracker.idle()
    published = []
  }, 30_000)

  function app(secret: string | null = SECRET, org = ORG, members: string[] | Error = []) {
    const env = { ...ENV, KILN_GITHUB_ORG: org }
    const source = secret ? { ...env, KILN_GITHUB_WEBHOOK_SECRET: secret } : env
    const { deps, logs: lines } = serverDeps(db, [], source)
    /** The logins of each look-up in the org. */
    const asked: string[] = []
    const isMember = async (login: string) => {
      asked.push(login)
      if (members instanceof Error) throw members
      return members.includes(login)
    }
    return { app: createApp({ ...deps, isMember, tracker }), lines, asked }
  }

  async function stored(): Promise<TeamDoc> {
    return new TeamDoc(await loadDoc(docs, ROOM, TEAM_DOC))
  }

  it('moves KLN-1 to In review when the pull request of the branch kln-1-stick-edits opens', async () => {
    const res = await app().app.fetch(hook(payload('pull-request-opened')))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ moved: ['KLN-1'], state: 'review' })
    const doc = await stored()
    expect(doc.issue(ID[0]!)!.state).toBe('review')
    const last = doc.history(ID[0]).at(-1)!
    expect([last.to, last.at, last.actor.kind, last.actor.id]).toEqual([
      'review',
      T0,
      ActorKind.GitHub,
      'joegaudet/kiln#40',
    ])
    // Each open client gets the move on the bus, from the server.
    expect(published).toContainEqual(
      expect.objectContaining({ type: 'doc-update', room: ROOM, origin: 'server' }),
    )
  })

  it('moves the three issues of a collapsed stack to Done, at the time of each merge', async () => {
    const { app: server } = app()
    for (const [n, branch] of [
      [41, 'kln-1-stick'],
      [42, 'kln-2-board'],
      [43, 'kln-3-sheet'],
    ] as const) {
      const res = await server.fetch(hook(payload('pull-request-closed', { number: n, branch })))
      expect(await res.json()).toEqual({ moved: [`KLN-${n - 40}`], state: 'done' })
    }
    const doc = await stored()
    expect(ID.slice(0, 3).map(id => doc.issue(id)!.state)).toEqual(['done', 'done', 'done'])
    expect(doc.history(ID[2]).at(-1)!.at).toBe(Date.parse('2026-12-07T10:30:00Z'))
  })

  it('projects the move, so the export and the metrics have it', async () => {
    await app().app.fetch(hook(payload('pull-request-closed')))
    const rows = await db
      .selectFrom('tracker_state_changes')
      .select(['issue', 'to_state', 'actor_kind', 'actor_id'])
      .where('actor_kind', '=', 'github')
      .execute()
    expect(rows).toEqual([
      { issue: ID[0], to_state: 'done', actor_kind: 'github', actor_id: 'joegaudet/kiln#40' },
    ])
  })

  it('writes one event only when GitHub sends the same delivery again', async () => {
    const { app: server } = app()
    await server.fetch(hook(payload('pull-request-opened')))
    const res = await server.fetch(hook(payload('pull-request-opened')))
    expect(await res.json()).toEqual({ moved: [] })
    expect((await stored()).history(ID[0]).filter(e => e.to === 'review')).toHaveLength(1)
  })

  it('finds the key in the title when the branch has none', async () => {
    const body = payload('pull-request-opened', { branch: 'stick-edits', title: 'KLN-2 Board' })
    expect(await (await app().app.fetch(hook(body))).json()).toEqual({
      moved: ['KLN-2'],
      state: 'review',
    })
  })

  it('finds the key after a magic word in the description when the branch and title have none', async () => {
    const body = payload('pull-request-opened', {
      branch: 'stick-edits',
      title: 'Board',
      body: 'The board of the stick.\n\nCloses KLN-3',
    })
    expect(await (await app().app.fetch(hook(body))).json()).toEqual({
      moved: ['KLN-3'],
      state: 'review',
    })
  })

  it('does not move an issue when the pull request merges into a branch that is not the trunk', async () => {
    const body = payload('pull-request-closed', { base: 'kln-0-base' })
    expect(await (await app().app.fetch(hook(body))).json()).toEqual({ moved: [] })
    expect((await stored()).issue(ID[0]!)!.state).toBe('started')
  })

  it('does not move an issue when the pull request closes with no merge', async () => {
    const body = payload('pull-request-closed', { merged: false })
    expect(await (await app().app.fetch(hook(body))).json()).toEqual({ moved: [] })
  })

  it('finds the issue by its old key after a rename of the team prefix', async () => {
    const renamed = await new PostgresKeyLedger(db, WORKSPACE).renameTeam('KLN', 'KIL')
    expect(renamed.ok).toBe(true)
    const body = payload('pull-request-opened', { branch: 'kln-1-stick-edits' })
    expect(await (await app().app.fetch(hook(body))).json()).toEqual({
      moved: ['KIL-1'],
      state: 'review',
    })
    expect((await stored()).issue(ID[0]!)!.state).toBe('review')
  })

  it('gives no move for a key that no issue has', async () => {
    const body = payload('pull-request-opened', { branch: 'kln-99-nothing' })
    expect(await (await app().app.fetch(hook(body))).json()).toEqual({ moved: [] })
  })

  it('moves an issue in Triage with no estimate: an estimate is optional', async () => {
    const res = await app().app.fetch(hook(payload('pull-request-opened', { branch: 'kln-4-x' })))
    expect(await res.json()).toEqual({ moved: ['KLN-4'], state: 'review' })
    expect((await stored()).issue(ID[3]!)!.state).toBe('review')
  })

  it('logs a refused move with no content, and answers 200: the server did not fail', async () => {
    // Linear backs the team, so only Linear moves its issues (FR-27).
    const handle = await loadDoc(docs, ROOM, TEAM_DOC)
    const vector = handle.encodeStateVector()
    new TeamDoc(handle).setTeam('backing', Backing.Linear.value)
    const update = Buffer.from(handle.encodeUpdate(vector)).toString('base64')
    await tracker.docs.append(ROOM, TEAM_DOC, update)
    handle.destroy()

    const res = await app().app.fetch(hook(payload('pull-request-opened')))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ moved: [] })
    expect(logs).toEqual([expect.stringMatching(/^github hook: KLN-1 stays: linear-backed/)])
    expect((await stored()).issue(ID[0]!)!.state).toBe('started')
  })

  it('moves issues only for the repos of the GitHub org of Kiln', async () => {
    const { app: server, lines } = app()
    for (const repo of ['octocat/kiln', 'joegaudet-two/kiln', 'octocat/joegaudet'])
      for (const name of ['pull-request-opened', 'pull-request-closed'] as const) {
        const res = await server.fetch(hook(payload(name, { repo })))
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ moved: [] })
      }
    expect((await stored()).issue(ID[0]!)!.state).toBe('started')
    expect(published).toEqual([])
    expect(lines).toContainEqual(
      expect.stringMatching(/^github hook \S+ pull_request closed octocat\/kiln#40: moved none$/),
    )
  })

  it('reads the name of the org in upper case and in lower case', async () => {
    const body = payload('pull-request-opened', { repo: 'ember-workbench/kiln' })
    const res = await app(SECRET, 'Ember-Workbench').app.fetch(hook(body))
    expect(await res.json()).toEqual({ moved: ['KLN-1'], state: 'review' })
  })

  it.each([
    ['a member with a branch of the repo', { association: 'MEMBER' }],
    ['a member that the payload does not name as one', { association: 'CONTRIBUTOR' }],
    ['Dependabot', { author: 'dependabot[bot]', association: 'CONTRIBUTOR' }],
    ['an app of the org, for its first pull request', { author: 'kiln[bot]', association: 'NONE' }],
    ['the owner, from a fork', { from: 'joe/kiln', association: 'OWNER' }],
    ['a member, from a fork', { from: 'ana/kiln', association: 'MEMBER' }],
    ['a collaborator, from a fork', { from: 'bo/kiln', association: 'COLLABORATOR' }],
  ])('moves an issue to In review for %s, with no look-up', async (_name, pr) => {
    const { app: server, asked } = app()
    const res = await server.fetch(hook(payload('pull-request-opened', pr)))
    expect(await res.json()).toEqual({ moved: ['KLN-1'], state: 'review' })
    expect(asked).toEqual([])
  })

  it('looks up the other authors of a fork in the org, and moves the issue for a member', async () => {
    const { app: server, asked } = app(SECRET, ORG, ['ana'])
    for (const [author, association, moved] of [
      ['bo', 'NONE', []],
      ['cy', 'FIRST_TIME_CONTRIBUTOR', []],
      ['dee', 'CONTRIBUTOR', []],
      ['ana', 'CONTRIBUTOR', ['KLN-1']],
    ] as const) {
      const body = payload('pull-request-opened', { from: `${author}/kiln`, author, association })
      const res = await server.fetch(hook(body))
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ moved })
    }
    expect(asked).toEqual(['bo', 'cy', 'dee', 'ana'])
  })

  it('uses one rule for opened, reopened and ready_for_review', async () => {
    const { app: server, asked } = app()
    const pr = { from: 'bo/kiln', author: 'bo', association: 'NONE' }
    for (const action of ['opened', 'reopened', 'ready_for_review'])
      expect(
        await (await server.fetch(hook(payload('pull-request-opened', { ...pr, action })))).json(),
      ).toEqual({ moved: [] })
    expect(asked).toEqual(['bo', 'bo', 'bo'])
    expect((await stored()).issue(ID[0]!)!.state).toBe('started')
  })

  it('uses the rule of the author at the merge too', async () => {
    const { app: server, asked } = app(SECRET, ORG, ['ana'])
    for (const [n, pr, moved] of [
      [1, { from: 'bo/kiln', author: 'bo', association: 'CONTRIBUTOR' }, []],
      [1, { from: null, author: 'bo', association: 'NONE' }, []],
      [1, { from: 'ana/kiln', author: 'ana', association: 'CONTRIBUTOR' }, ['KLN-1']],
      [2, { from: null, author: 'ana', association: 'NONE' }, ['KLN-2']],
      [3, { from: 'cy/kiln', author: 'cy', association: 'COLLABORATOR' }, ['KLN-3']],
    ] as const) {
      const body = payload('pull-request-closed', { branch: `kln-${n}-x`, ...pr })
      const res = await server.fetch(hook(body))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual(moved.length ? { moved, state: 'done' } : { moved: [] })
    }
    expect(asked).toEqual(['bo', 'bo', 'ana', 'ana'])
  })

  it('looks up the author only when the pull request names an issue that exists', async () => {
    const { app: server, asked } = app(SECRET, ORG, new GitHubOrgError('GitHub failed'))
    const pr = { from: 'bo/kiln', author: 'bo', association: 'NONE', title: 'Board', body: '' }
    for (const branch of ['stick-edits', 'kln-99-nothing', 'abc-1-another-tracker'])
      for (const name of ['pull-request-opened', 'pull-request-closed'] as const) {
        const res = await server.fetch(hook(payload(name, { ...pr, branch })))
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ moved: [] })
      }
    expect(asked).toEqual([])
  })

  it.each(['dependabot[bot]', 'renovate[bot]'])(
    'reads the branch and the title of a pull request of %s, not the description',
    async author => {
      const { app: server } = app()
      const pr = { author, association: 'CONTRIBUTOR', branch: 'bump-1', title: 'Bump one' }
      for (const name of ['pull-request-opened', 'pull-request-closed'] as const) {
        const res = await server.fetch(hook(payload(name, { ...pr, body: 'Fixes KLN-1' })))
        expect(await res.json()).toEqual({ moved: [] })
      }
      const title = payload('pull-request-opened', { ...pr, title: 'KLN-2 Bump one' })
      expect(await (await server.fetch(hook(title))).json()).toMatchObject({ moved: ['KLN-2'] })
      const branch = payload('pull-request-opened', { ...pr, branch: 'kln-3-bump' })
      expect(await (await server.fetch(hook(branch))).json()).toMatchObject({ moved: ['KLN-3'] })
    },
  )

  it('reads the description of a pull request of another app of the org', async () => {
    const pr = { author: 'kiln[bot]', branch: 'stick-edits', title: 'Board', body: 'Fixes KLN-1' }
    const res = await app().app.fetch(hook(payload('pull-request-opened', pr)))
    expect(await res.json()).toEqual({ moved: ['KLN-1'], state: 'review' })
  })

  it('reads a pull request with no head repo and no user, and moves nothing', async () => {
    const { app: server, asked } = app()
    for (const name of ['pull-request-opened', 'pull-request-closed'] as const) {
      const res = await server.fetch(
        hook(payload(name, { from: null, author: null, association: 'NONE' })),
      )
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ moved: [] })
    }
    expect(asked).toEqual([])
  })

  it('answers 503 when GitHub does not answer the look-up, so the owner can deliver it again', async () => {
    const error = new GitHubOrgError('GitHub GET /orgs/joegaudet/memberships/ana failed: 502')
    const pr = { from: 'ana/kiln', author: 'ana', association: 'NONE' }
    const { app: server, lines } = app(SECRET, ORG, error)
    const res = await server.fetch(hook(payload('pull-request-opened', pr)))
    expect(res.status).toBe(503)
    expect(lines).toContain(`roles: ${error.message}`)
    expect((await stored()).issue(ID[0]!)!.state).toBe('started')
    const again = await app(SECRET, ORG, ['ana']).app.fetch(
      hook(payload('pull-request-opened', pr)),
    )
    expect(await again.json()).toEqual({ moved: ['KLN-1'], state: 'review' })
  })

  it('refuses a request with a wrong signature or no signature, and moves nothing', async () => {
    const body = payload('pull-request-opened')
    for (const signature of [sign(JSON.stringify(body), 'another secret'), null]) {
      const res = await app().app.fetch(hook(body, { signature }))
      expect(res.status).toBe(401)
    }
    expect((await stored()).issue(ID[0]!)!.state).toBe('started')
  })

  it('refuses each request when the server has no webhook secret', async () => {
    const res = await app(null).app.fetch(hook(payload('pull-request-opened')))
    expect(res.status).toBe(401)
  })

  it('answers the ping and each other event with no move', async () => {
    const { app: server } = app()
    for (const event of ['ping', 'push']) {
      const res = await server.fetch(hook({ zen: 'Keep it logically awesome.' }, { event }))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ moved: [] })
    }
  })

  it('answers 400 for a pull request event that Kiln cannot read', async () => {
    const res = await app().app.fetch(hook({ action: 'opened' }))
    expect(res.status).toBe(400)
  })

  it('logs the hook with its result, and no title or branch', async () => {
    const { app: server, lines } = app()
    await server.fetch(hook(payload('pull-request-opened')))
    await server.fetch(hook(payload('pull-request-closed', { merged: false })))
    await server.fetch(hook({ zen: 'Keep it logically awesome.' }, { event: 'ping' }))
    const DELIVERY = '72d3162e-cc78-11e3-81ab-4c9367dc0958'
    expect(lines.filter(line => line.startsWith('github hook'))).toEqual([
      `github hook ${DELIVERY} pull_request opened joegaudet/kiln#40: moved KLN-1`,
      `github hook ${DELIVERY} pull_request closed joegaudet/kiln#40: moved none`,
      `github hook ${DELIVERY} ping: moved none`,
    ])
    expect(lines.filter(line => line.startsWith('POST'))).toHaveLength(3)
    expect(logs).toContain('github hook: opened joegaudet/kiln#40 moved KLN-1 to review')
  })
})

describe('pullRequestMove: the step of each action', () => {
  const step = (action: string, name: 'pull-request-opened' | 'pull-request-closed') =>
    pullRequestMove(payload(name, { action }), T0, ORG).step

  it('gives In review for opened, reopened and ready_for_review', () => {
    for (const action of ['opened', 'reopened', 'ready_for_review'])
      expect(step(action, 'pull-request-opened')).toBe(PullRequestStep.Open)
  })

  it('gives no step for edited, synchronize and converted_to_draft', () => {
    for (const action of ['edited', 'synchronize', 'converted_to_draft'])
      expect(step(action, 'pull-request-opened')).toBeNull()
  })

  it('gives Done only for a merged close into the default branch', () => {
    expect(step('closed', 'pull-request-closed')).toBe(PullRequestStep.Merge)
    const body = payload('pull-request-closed', { merged: false })
    expect(pullRequestMove(body, T0, ORG).step).toBeNull()
  })

  it('takes the time of the delivery for an open, and the merge time of GitHub for a merge', () => {
    expect(pullRequestMove(payload('pull-request-opened'), T0, ORG).at).toBe(T0)
    expect(pullRequestMove(payload('pull-request-closed'), T0, ORG).at).not.toBe(T0)
  })
})
