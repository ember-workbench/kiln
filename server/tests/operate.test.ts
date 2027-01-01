// FR-3 and WI-6 of the Kiln Tracker PRD: Operate on the Kiln server. The server reads the flags
// through @kiln/flags: Benchdog with its admin API (it can step, halt and start a rollout again),
// Waffle from the snapshots of its poll, and the GitHub deployments. Only owners see Operate,
// and the tokens of the sources never leave the server.
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { FlagSourceKind, SnapshotHistory, type OperateAnswer } from '@kiln/flags'
import { DEFAULT_WORKFLOW, workflowWire, type OpsIssue, type ReleaseStep } from '@kiln/tracker-docs'
import type { KilnDatabase } from '@kiln/db'
import { createApp } from '../src/app.ts'
import { createSession } from '../src/sessions.ts'
import { addOwners, ENV, json, migratedDatabase, ORIGIN, serverDeps, T0 } from './support.ts'

const answer = (name: string) =>
  JSON.parse(readFileSync(new URL(`./answers/${name}`, import.meta.url), 'utf8')) as unknown

const BENCHDOG = 'https://benchdog.example.com/benchdog/api'
const BENCHDOG_TOKEN = 'bd_0123456789abcdef'
const WAFFLE_TOKEN = 'waffle_0123456789abcdef'
const CRON_SECRET = 'cron_0123456789abcdef'

export const FLAG_ENV = {
  ...ENV,
  KILN_BENCHDOG_URL: BENCHDOG,
  KILN_BENCHDOG_TOKEN: BENCHDOG_TOKEN,
  KILN_WAFFLE_URL: 'https://harnessed.example.com/kiln/waffle',
  KILN_WAFFLE_TOKEN: WAFFLE_TOKEN,
  KILN_WAFFLE_ADMIN_URL: 'https://harnessed.example.com/admin/',
  CRON_SECRET,
}

interface Call {
  method: string
  url: string
  authorization: string | null
  ifMatch: string | null
  body: unknown
}

/** A fake Benchdog admin API and a fake Waffle view, on the recorded answers. */
function fakeProviders() {
  const calls: Call[] = []
  const flags = answer('benchdog/flags-production.json') as {
    flags: Record<string, Record<string, unknown>>
  }
  let waffle = answer('benchdog/waffle-view.json')
  let benchdogUp = true
  const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input)
    const headers = new Headers(init.headers)
    const method = init.method ?? 'GET'
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null
    calls.push({
      method,
      url,
      authorization: headers.get('authorization'),
      ifMatch: headers.get('if-match'),
      body,
    })
    if (url.startsWith('https://harnessed.example.com/')) return json(waffle)
    if (!benchdogUp) throw new TypeError('fetch failed')
    const path = url.slice(BENCHDOG.length)
    const flag = /^\/environments\/production\/flags\/([^/?]+)(\/kill)?$/.exec(path)
    if (path === '/environments') return json(answer('benchdog/environments.json'))
    if (path === '/environments/production/flags') return json(flags)
    if (path.startsWith('/environments/production/audit'))
      return json(answer('benchdog/audit-production.json'))
    if (flag && method === 'GET') {
      const found = flags.flags[flag[1]!]
      return found
        ? new Response(JSON.stringify(found), { headers: { etag: '"set-6"' } })
        : json({ error: { code: 'NOT_FOUND' } }, 404)
    }
    if (flag && method === 'PUT') {
      flags.flags[flag[1]!] = (body as { flag: Record<string, unknown> }).flag
      return json((body as { flag: unknown }).flag)
    }
    if (flag?.[2] && method === 'POST') {
      flags.flags[flag[1]!] = { ...flags.flags[flag[1]!], enabled: false }
      return json(flags.flags[flag[1]!])
    }
    return json({ error: { code: 'NOT_FOUND' } }, 404)
  }) as typeof globalThis.fetch
  return {
    fetch,
    calls,
    flags,
    down: () => void (benchdogUp = false),
    waffleNow: (next: unknown) => void (waffle = next),
  }
}

describe('Operate on the Kiln server', () => {
  let db: KilnDatabase
  let owner: string
  let member: string
  beforeEach(async () => {
    db = (await migratedDatabase()).db
    await addOwners('joegaudet', 'monalisa')
    owner = (await createSession(db, { login: 'joegaudet', node_id: 'U_1' }, T0)).session
    member = (await createSession(db, { login: 'octocat', node_id: 'U_2' }, T0)).session
  }, 30_000)

  function server() {
    const providers = fakeProviders()
    const { deps } = serverDeps(db, [], FLAG_ENV)
    deps.fetch = providers.fetch
    return { app: createApp(deps), providers }
  }

  const get = (path: string, session?: string, headers: Record<string, string> = {}) =>
    new Request(`https://kiln-server.vercel.app${path}`, {
      headers: {
        origin: ORIGIN,
        ...(session ? { authorization: `Bearer ${session}` } : {}),
        ...headers,
      },
    })

  const post = (path: string, session: string) =>
    new Request(`https://kiln-server.vercel.app${path}`, {
      method: 'POST',
      headers: { origin: ORIGIN, authorization: `Bearer ${session}` },
    })

  async function savedWaffle(at: number) {
    const history = new SnapshotHistory(FlagSourceKind.Waffle)
    history.record(T0 - 86_400_000, new Map([['flag:checkout.v2', 0.05]]))
    history.record(
      at,
      new Map([
        ['flag:checkout.v2', 0.25],
        ['switch:maintenance', 0],
        ['sample:log.sample', 0.125],
      ]),
    )
    await db
      .insertInto('kiln_flag_snapshots')
      .values({
        source: 'waffle',
        history: JSON.stringify(history.toJSON()),
        polled_at: new Date(at),
      })
      .execute()
  }

  it('answers 401 with no session, and 403 "Owners only" to a user who is not an owner', async () => {
    const { app, providers } = server()
    expect((await app.fetch(get('/operate'))).status).toBe(401)
    const res = await app.fetch(get('/operate', member))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Owners only' })
    expect(providers.calls).toEqual([])
  })

  it('shows each flag with its source, its status and the audit log to an owner', async () => {
    await savedWaffle(T0 - 120_000)
    const { app, providers } = server()
    const res = await app.fetch(get('/operate?env=production', owner))
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      environment: string
      environments: string[]
      flags: {
        key: string
        source: string
        status: string
        exposure: number
        link: string | null
      }[]
      audit: {
        action: string
        flag: string
        actor: string
        before: number | null
        after: number | null
      }[]
      sources: { kind: string; connected: boolean; via: string | null; polledAt: string | null }[]
    }
    expect(body.environment).toBe('production')
    expect(body.environments).toEqual(['development', 'production'])
    expect(body.flags.map(f => [f.key, f.source, f.status, f.exposure, f.link])).toEqual([
      ['list.dense', 'benchdog', 'halted', 0, null],
      ['pr.claude-panel', 'benchdog', 'stale', 1, null],
      ['tracker.issues', 'benchdog', 'off', 0, null],
      ['tracker.operate', 'benchdog', 'on', 0, null],
      ['tracker.story-stick', 'benchdog', 'rolling-out', 0.25, null],
      [
        'flag:checkout.v2',
        'waffle',
        'partial',
        0.25,
        'https://harnessed.example.com/admin/waffle/flag/',
      ],
      [
        'sample:log.sample',
        'waffle',
        'partial',
        0.125,
        'https://harnessed.example.com/admin/waffle/sample/',
      ],
      [
        'switch:maintenance',
        'waffle',
        'off',
        0,
        'https://harnessed.example.com/admin/waffle/switch/',
      ],
    ])
    expect(body.audit[0]).toEqual({
      action: 'flag.update',
      flag: 'tracker.story-stick',
      actor: 'Kiln',
      reason: 'octocat stepped tracker.story-stick to 25% in Kiln',
      at: '2026-12-06T19:00:00Z',
      before: 0.05,
      after: 0.25,
    })
    expect(body.sources).toEqual([
      { kind: 'benchdog', connected: true, via: null, polledAt: null, error: null },
      {
        kind: 'waffle',
        connected: true,
        via: 'view',
        polledAt: new Date(T0 - 120_000).toISOString(),
        error: null,
      },
      { kind: 'deployments', connected: true, via: null, polledAt: null, error: null },
    ])
    // The server calls Benchdog with its token. The answer has no token.
    expect(providers.calls.every(call => call.authorization === `Bearer ${BENCHDOG_TOKEN}`)).toBe(
      true,
    )
    const text = JSON.stringify(body)
    for (const secret of [BENCHDOG_TOKEN, WAFFLE_TOKEN, CRON_SECRET])
      expect(text).not.toContain(secret)
  })

  it('shows the open issues that Benchdog filed, from the projection (FR-19)', async () => {
    const row = (key: string, title: string, state: string, labels: string[], at: number) => ({
      workspace: 'kiln',
      team: 'OPS',
      issue: `00000000-0000-4000-8000-00000000000${key.at(-1)}`,
      key,
      title,
      state,
      priority: labels[0] === 'rollout-halted' ? 'urgent' : 'low',
      estimate_min: labels[0] === 'stale-flag' ? 1 : null,
      estimate_median: labels[0] === 'stale-flag' ? 1 : null,
      estimate_max: labels[0] === 'stale-flag' ? 1 : null,
      assignee: null,
      labels: JSON.stringify(labels),
      parent: null,
      project: null,
      cycle: null,
      due: null,
      flag: 'x',
      rank: 'a0',
      created_at: new Date(at),
      created_by: 'benchdog',
    })
    await db
      .insertInto('tracker_teams')
      .values({
        workspace: 'kiln',
        team: 'OPS',
        key: 'OPS',
        name: 'Operations',
        workflow: JSON.stringify(workflowWire(DEFAULT_WORKFLOW)),
        projected_at: new Date(T0),
      })
      .execute()
    await db
      .insertInto('tracker_issues')
      .values([
        row('OPS-4', 'Remove the flag pr.claude-panel', 'backlog', ['stale-flag'], T0 - 9e6),
        row('OPS-6', 'The rollout of list.dense halted: errors', 'triage', ['rollout-halted'], T0),
        row('OPS-5', 'An old halt', 'done', ['rollout-halted'], T0 - 5e6),
      ])
      .execute()
    const { app } = server()
    const body = (await (await app.fetch(get('/operate', owner))).json()) as { filed: unknown }
    expect(body.filed).toEqual([
      {
        key: 'OPS-6',
        team: 'OPS',
        title: 'The rollout of list.dense halted: errors',
        state: 'Triage',
        category: 'triage',
        priority: 'urgent',
        kind: 'rollout-halted',
        likelyDays: null,
        at: new Date(T0).toISOString(),
      },
      {
        key: 'OPS-4',
        team: 'OPS',
        title: 'Remove the flag pr.claude-panel',
        state: 'Backlog',
        category: 'backlog',
        priority: 'low',
        kind: 'stale-flag',
        likelyDays: 1,
        at: new Date(T0 - 9e6).toISOString(),
      },
    ])
  })

  it('shows the read-only flags only in the environment of the flag sources', async () => {
    await savedWaffle(T0 - 120_000)
    const { app } = server()
    const res = await app.fetch(get('/operate?env=development', owner))
    const body = (await res.json()) as { environment: string; flags: { source: string }[] }
    expect(body.environment).toBe('development')
    expect(body.flags.filter(f => f.source === 'waffle')).toEqual([])
  })

  it('shows the sources of the settings: Waffle by SQL with no admin page, and no Benchdog', async () => {
    await savedWaffle(T0)
    const { deps } = serverDeps(db, [], {
      ...ENV,
      KILN_WAFFLE_DATABASE_URL: 'postgres://reader@django.example.com/app',
    })
    const app = createApp(deps)
    const body = (await (await app.fetch(get('/operate', owner))).json()) as OperateAnswer
    expect(body.environments).toEqual(['production'])
    expect(body.audit).toEqual([])
    expect(body.flags.map(flag => [flag.key, flag.link])).toEqual([
      ['flag:checkout.v2', null],
      ['sample:log.sample', null],
      ['switch:maintenance', null],
    ])
    expect(body.sources.map(({ kind, via, error }) => [kind, via, error])).toEqual([
      ['waffle', 'database', null],
      ['deployments', null, null],
    ])
    const step = await app.fetch(post('/operate/flags/kiln.x/step', owner))
    expect([step.status, await step.json()]).toEqual([404, { error: 'The server has no Benchdog' }])
  })

  it('still shows the other sources when Benchdog does not answer', async () => {
    await savedWaffle(T0 - 120_000)
    const { app, providers } = server()
    providers.down()
    const body = (await (await app.fetch(get('/operate', owner))).json()) as {
      environments: string[]
      flags: { source: string }[]
      sources: { kind: string; connected: boolean; error: string | null }[]
    }
    expect(body.environments).toEqual(['production'])
    expect(body.flags.map(f => f.source)).toEqual(['waffle', 'waffle', 'waffle'])
    expect(body.sources[0]).toEqual(
      expect.objectContaining({
        kind: 'benchdog',
        connected: false,
        error: 'Benchdog did not answer',
      }),
    )
  })

  it('reads the answers of Benchdog as Millwork values, and names a bad field', async () => {
    const { providers } = server()
    const fetch = providers.fetch
    const { deps } = serverDeps(db, [], FLAG_ENV)
    deps.fetch = (async (input: string | URL | Request, init?: RequestInit) =>
      String(input).includes('/audit')
        ? json({ entries: [{ action: 'flag.update', at: 7, environment: 'production' }] })
        : fetch(input, init)) as typeof globalThis.fetch
    const body = (await (await createApp(deps).fetch(get('/operate', owner))).json()) as {
      sources: { kind: string; connected: boolean; error: string | null }[]
    }
    expect(body.sources[0]).toEqual(expect.objectContaining({ kind: 'benchdog', connected: false }))
    expect(body.sources[0]?.error).toMatch(/^Kiln cannot read the answer of Benchdog: .*at/)
  })

  it('keeps each field of the flag that Kiln does not read when it steps a rollout', async () => {
    const { app, providers } = server()
    providers.flags.flags['tracker.story-stick'] = {
      ...providers.flags.flags['tracker.story-stick'],
      variations: [
        { key: 'off', value: false },
        { key: 'on', value: true },
      ],
      rules: [
        { id: 'staff', expression: { eq: [{ attr: 'staff' }, true] }, serve: { variation: 'on' } },
      ],
      owner: 'joegaudet',
    }
    await app.fetch(post('/operate/flags/tracker.story-stick/step', owner))
    const put = providers.calls.find(call => call.method === 'PUT')
    expect((put?.body as { flag: Record<string, unknown> }).flag).toEqual(
      expect.objectContaining({
        variations: [
          { key: 'off', value: false },
          { key: 'on', value: true },
        ],
        rules: [
          {
            id: 'staff',
            expression: { eq: [{ attr: 'staff' }, true] },
            serve: { variation: 'on' },
          },
        ],
        owner: 'joegaudet',
      }),
    )
  })

  it('steps a Benchdog rollout to the next step, with the login of the owner in the reason', async () => {
    const { app, providers } = server()
    const res = await app.fetch(post('/operate/flags/tracker.story-stick/step', owner))
    expect(res.status).toBe(200)
    const put = providers.calls.find(call => call.method === 'PUT')
    expect(put).toEqual({
      method: 'PUT',
      url: `${BENCHDOG}/environments/production/flags/tracker.story-stick`,
      authorization: `Bearer ${BENCHDOG_TOKEN}`,
      ifMatch: '"set-6"',
      body: {
        flag: {
          key: 'tracker.story-stick',
          enabled: true,
          tags: ['client'],
          gates: { groups: ['owners'], percentageOfActors: 50 },
        },
        reason: 'joegaudet stepped tracker.story-stick to 50% in Kiln',
      },
    })
    // The answer is Operate again, with the new state.
    const body = (await res.json()) as { flags: { key: string; exposure: number }[] }
    expect(body.flags.find(f => f.key === 'tracker.story-stick')?.exposure).toBe(0.5)
  })

  it('halts a rollout with the kill of Benchdog', async () => {
    const { app, providers } = server()
    const res = await app.fetch(post('/operate/flags/tracker.story-stick/halt', owner))
    expect(res.status).toBe(200)
    expect(providers.calls.find(call => call.method === 'POST')).toEqual(
      expect.objectContaining({
        url: `${BENCHDOG}/environments/production/flags/tracker.story-stick/kill`,
        body: { reason: 'joegaudet halted tracker.story-stick in Kiln' },
      }),
    )
  })

  it('starts a halted rollout again at 5%', async () => {
    const { app, providers } = server()
    await app.fetch(post('/operate/flags/list.dense/restart', owner))
    const put = providers.calls.find(call => call.method === 'PUT')
    expect(put?.body).toEqual({
      flag: {
        key: 'list.dense',
        enabled: true,
        tags: ['client'],
        gates: { percentageOfActors: 5 },
      },
      reason: 'joegaudet started list.dense again at 5% in Kiln',
    })
  })

  it('refuses a step at 100%, a control that is not known, and a user who is not an owner', async () => {
    const { app, providers } = server()
    const full = await app.fetch(post('/operate/flags/pr.claude-panel/step', owner))
    expect(full.status).toBe(409)
    expect(await full.json()).toEqual({ error: 'The rollout of pr.claude-panel is at 100%' })
    expect((await app.fetch(post('/operate/flags/list.dense/delete', owner))).status).toBe(404)
    expect((await app.fetch(post('/operate/flags/list.dense/halt', member))).status).toBe(403)
    expect(providers.calls.filter(call => call.method !== 'GET')).toEqual([])
  })

  it('refuses a control of a read-only flag: Kiln cannot change Waffle', async () => {
    const { app, providers } = server()
    const res = await app.fetch(post('/operate/flags/flag:checkout.v2/step', owner))
    expect(res.status).toBe(404)
    expect(providers.calls.filter(call => call.method !== 'GET')).toEqual([])
  })
})

describe('the flags of Kiln for the app (FR-2)', () => {
  let db: KilnDatabase
  beforeEach(async () => {
    db = (await migratedDatabase()).db
    await addOwners('joegaudet', 'monalisa')
  }, 30_000)

  it('gives the client payload of Benchdog for the login of the session', async () => {
    const owner = (await createSession(db, { login: 'joegaudet', node_id: 'U_1' }, T0)).session
    const providers = fakeProviders()
    const { deps } = serverDeps(db, [], FLAG_ENV)
    deps.fetch = providers.fetch
    const app = createApp(deps)
    const flagsOf = async (session?: string) => {
      const res = await app.fetch(
        new Request('https://kiln-server.vercel.app/flags', {
          headers: { origin: ORIGIN, ...(session ? { authorization: `Bearer ${session}` } : {}) },
        }),
      )
      expect(res.status).toBe(200)
      const body = (await res.json()) as { flags: Record<string, { value: unknown }> }
      return Object.fromEntries(Object.entries(body.flags).map(([key, flag]) => [key, flag.value]))
    }
    expect(await flagsOf(owner)).toEqual(
      expect.objectContaining({ 'tracker.operate': true, 'tracker.issues': false }),
    )
    expect(await flagsOf()).toEqual(expect.objectContaining({ 'tracker.operate': false }))
  })

  it('gives no flags when the server has no Benchdog: each flag keeps its default', async () => {
    const { deps } = serverDeps(db, [])
    const res = await createApp(deps).fetch(
      new Request('https://kiln-server.vercel.app/flags', { headers: { origin: ORIGIN } }),
    )
    expect(await res.json()).toEqual({ generatedAt: new Date(T0).toISOString(), flags: {} })
  })
})

describe('the poll of the flag sources (a Vercel cron job)', () => {
  let db: KilnDatabase
  beforeEach(async () => {
    db = (await migratedDatabase()).db
    await addOwners('joegaudet', 'monalisa')
  }, 30_000)

  const cron = (secret?: string) =>
    new Request('https://kiln-server.vercel.app/cron/flags', {
      headers: secret ? { authorization: `Bearer ${secret}` } : {},
    })

  it('answers 401 without the CRON_SECRET of Vercel', async () => {
    const providers = fakeProviders()
    const { deps } = serverDeps(db, [], FLAG_ENV)
    deps.fetch = providers.fetch
    const app = createApp(deps)
    expect((await app.fetch(cron())).status).toBe(401)
    expect((await app.fetch(cron('wrong'))).status).toBe(401)
    expect(providers.calls).toEqual([])
  })

  it('polls Waffle, and saves its history in Postgres from one run to the next', async () => {
    const providers = fakeProviders()
    const { deps, later } = serverDeps(db, [], FLAG_ENV)
    deps.fetch = providers.fetch
    const app = createApp(deps)
    const first = await app.fetch(cron(CRON_SECRET))
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ polled: ['waffle'], failed: [] })
    expect(providers.calls[0]).toEqual(
      expect.objectContaining({ authorization: `Bearer ${WAFFLE_TOKEN}` }),
    )
    later(300_000)
    providers.waffleNow({
      flags: [{ name: 'checkout.v2', everyone: null, percent: '50.0' }],
      switches: [{ name: 'maintenance', active: false }],
      samples: [{ name: 'log.sample', percent: '12.5' }],
    })
    // A new app, as on a new Vercel instance: the history comes from Postgres.
    const again = createApp(deps)
    expect((await again.fetch(cron(CRON_SECRET))).status).toBe(200)
    const row = await db
      .selectFrom('kiln_flag_snapshots')
      .selectAll()
      .where('source', '=', 'waffle')
      .executeTakeFirstOrThrow()
    const history = SnapshotHistory.fromJSON(row.history as never)
    const checkout = history.histories().find(flag => flag.key === 'flag:checkout.v2')
    expect(checkout?.events.map(event => [event.at, event.exposure])).toEqual([
      [T0, 0.25],
      [T0 + 300_000, 0.5],
    ])
    expect(row.polled_at.getTime()).toBe(T0 + 300_000)
  })

  /** A fake tracker that keeps each call of the cron job. */
  function fakeTracker() {
    const calls: unknown[][] = []
    return {
      calls,
      tracker: {
        movePullRequest: async () => ({ moved: [] }),
        releaseFlag: async (flag: string, step: ReleaseStep, at: number) => {
          calls.push(['release', flag, step.value, at])
          return { moved: [`KLN-${calls.length}`] }
        },
        fileOps: async (issue: OpsIssue, at: number) => {
          calls.push(['file', issue.kind.value, issue.flag, issue.title, issue.dedupe, at])
          return 'OPS-1'
        },
      },
    }
  }

  it('files an OPS issue for each stale flag, through the flag sources of Operate (FR-19)', async () => {
    const providers = fakeProviders()
    const { deps } = serverDeps(db, [], FLAG_ENV)
    const { calls, tracker } = fakeTracker()
    const res = await createApp({ ...deps, fetch: providers.fetch, tracker }).fetch(
      cron(CRON_SECRET),
    )
    expect(calls.filter(call => call[0] === 'file')).toEqual([
      [
        'file',
        'stale-flag',
        'pr.claude-panel',
        'Remove the flag pr.claude-panel',
        'stale/benchdog/pr.claude-panel',
        T0,
      ],
    ])
    expect(await res.json()).toEqual(expect.objectContaining({ filed: ['OPS-1'] }))
  })

  it('moves the issues of Benchdog flags too, so a lost delivery of the sink moves them later', async () => {
    const providers = fakeProviders()
    const { deps } = serverDeps(db, [], FLAG_ENV)
    const { calls, tracker } = fakeTracker()
    await createApp({ ...deps, fetch: providers.fetch, tracker }).fetch(cron(CRON_SECRET))
    expect(calls).toContainEqual(['release', 'tracker.story-stick', 'release', expect.any(Number)])
  })

  it('moves the issues of a read-only flag to In release, then Live after 24 hours at 100%', async () => {
    const providers = fakeProviders()
    const { deps, later } = serverDeps(db, [], FLAG_ENV)
    const { calls, tracker } = fakeTracker()
    const app = createApp({ ...deps, fetch: providers.fetch, tracker })
    await app.fetch(cron(CRON_SECRET))
    later(300_000)
    providers.waffleNow({
      flags: [{ name: 'checkout.v2', everyone: true, percent: null }],
      switches: [],
      samples: [],
    })
    await app.fetch(cron(CRON_SECRET))
    later(24 * 3_600_000)
    await app.fetch(cron(CRON_SECRET))
    const moves = calls.filter(call => call[0] === 'release' && call[1] === 'flag:checkout.v2')
    // Each run sends the moves again; a move only goes forward, so the tracker writes each once.
    expect(moves.at(-1)).toEqual(['release', 'flag:checkout.v2', 'live', T0 + 300_000 + 86_400_000])
    expect(moves[0]).toEqual(['release', 'flag:checkout.v2', 'release', T0])
  })

  it('gives the source that failed, and keeps the saved history', async () => {
    const providers = fakeProviders()
    const { deps, later } = serverDeps(db, [], FLAG_ENV)
    deps.fetch = providers.fetch
    expect((await createApp(deps).fetch(cron(CRON_SECRET))).status).toBe(200)
    const saved = await db.selectFrom('kiln_flag_snapshots').selectAll().execute()
    expect(saved.map(row => [row.source, row.polled_at.getTime()])).toEqual([['waffle', T0]])

    later(300_000)
    deps.fetch = (async () => json({}, 503)) as typeof fetch
    const res = await createApp(deps).fetch(cron(CRON_SECRET))
    expect(await res.json()).toEqual({ polled: [], failed: ['waffle'] })
    expect(await db.selectFrom('kiln_flag_snapshots').selectAll().execute()).toEqual(saved)
  })
})
