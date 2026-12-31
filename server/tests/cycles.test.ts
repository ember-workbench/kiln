// Kiln Tracker WI-32: GET /cycles gives the feature cycles of a team. The server reads the flag
// history of each configured source of @kiln/flags (the audit log of Benchdog, the saved poll of
// Waffle, the GitHub deployments) and joins it with the projection of the team.
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { FlagSourceKind, SnapshotHistory, type CyclesAnswer, type Deployment } from '@kiln/flags'
import { DEFAULT_WORKFLOW, workflowWire } from '@kiln/tracker-docs'
import type { KilnDatabase } from '@kiln/db'
import { createApp } from '../src/app.ts'
import { createSession } from '../src/sessions.ts'
import { addMembers, ENV, json, migratedDatabase, ORIGIN, serverDeps, T0 } from './support.ts'

const answer = (name: string) =>
  JSON.parse(readFileSync(new URL(`./answers/${name}`, import.meta.url), 'utf8')) as unknown

const BENCHDOG = 'https://benchdog.example.com/benchdog/api'
const BENCHDOG_TOKEN = 'bd_0123456789abcdef'
const WAFFLE_TOKEN = 'waffle_0123456789abcdef'
const DAY = 86_400_000

const FLAG_ENV = {
  ...ENV,
  KILN_BENCHDOG_URL: BENCHDOG,
  KILN_BENCHDOG_TOKEN: BENCHDOG_TOKEN,
  KILN_WAFFLE_URL: 'https://harnessed.example.com/kiln/waffle',
  KILN_WAFFLE_TOKEN: WAFFLE_TOKEN,
}

describe('GET /cycles', () => {
  let db: KilnDatabase

  beforeEach(async () => {
    db = (await migratedDatabase()).db
    await addMembers(db, [
      { team: 'OPS', login: 'joegaudet' },
      { team: 'HAR', login: 'joegaudet' },
      { team: 'WEB', login: 'octocat' },
    ])
    await db
      .insertInto('tracker_teams')
      .values({
        workspace: 'kiln',
        team: 'HAR',
        key: 'HAR',
        name: 'Harnessed',
        workflow: JSON.stringify(workflowWire(DEFAULT_WORKFLOW)),
        projected_at: new Date(T0),
      })
      .execute()
    const issue = (id: string, team: string, flag: string, state: string) => ({
      workspace: 'kiln',
      team,
      issue: id,
      key: null,
      title: id,
      state,
      priority: 'none',
      estimate_min: 1,
      estimate_median: 2,
      estimate_max: 3,
      assignee: null,
      labels: JSON.stringify([]),
      parent: null,
      project: null,
      cycle: null,
      due: null,
      flag,
      rank: 'a0',
      created_at: new Date(T0 - 90 * DAY),
      created_by: 'joegaudet',
    })
    await db
      .insertInto('tracker_issues')
      .values([
        issue('s1', 'HAR', 'tracker.story-stick', 'in-release'),
        issue('p1', 'HAR', 'pr.claude-panel', 'live'),
        issue('w1', 'HAR', 'flag:checkout.v2', 'in-release'),
        issue('r1', 'HAR', 'runner.cache', 'done'),
        issue('x1', 'WEB', 'tracker.story-stick', 'started'),
      ])
      .execute()
    const change = (id: string, n: number, to: string, at: string | number) => ({
      workspace: 'kiln',
      team: id === 'x1' ? 'WEB' : 'HAR',
      issue: id,
      event: `e${n}`,
      from_state: null,
      to_state: to,
      at: new Date(at),
      actor_kind: 'person',
      actor_id: 'joegaudet',
    })
    await db
      .insertInto('tracker_state_changes')
      .values([
        change('s1', 1, 'started', '2026-12-01T09:00:00Z'),
        change('s1', 2, 'done', '2026-12-02T09:00:00Z'),
        change('p1', 1, 'started', '2026-09-28T09:00:00Z'),
        change('p1', 2, 'done', '2026-09-30T09:00:00Z'),
        change('w1', 1, 'started', T0 - 3 * DAY),
        change('w1', 2, 'done', T0 - 2 * DAY),
        change('r1', 1, 'started', T0 - 4 * DAY),
        change('r1', 2, 'review', T0 - 3.5 * DAY),
        change('r1', 3, 'done', T0 - 3 * DAY),
        change('x1', 1, 'started', '2026-11-01T09:00:00Z'),
      ])
      .execute()
    const waffle = new SnapshotHistory(FlagSourceKind.Waffle)
    waffle.record(T0 - DAY, new Map([['flag:checkout.v2', 0.05]]))
    waffle.record(T0 - 120_000, new Map([['flag:checkout.v2', 0.25]]))
    await db
      .insertInto('kiln_flag_snapshots')
      .values({
        source: 'waffle',
        history: JSON.stringify(waffle.toJSON()),
        polled_at: new Date(T0 - 120_000),
      })
      .execute()
  }, 30_000)

  /** The app on a fake Benchdog with the recorded audit log. */
  function server(options: { benchdogUp?: boolean; deployments?: Deployment[] } = {}) {
    const { deps } = serverDeps(db, [], FLAG_ENV)
    const calls: string[] = []
    deps.fetch = (async (input: string | URL | Request) => {
      const url = String(input)
      calls.push(url)
      if (options.benchdogUp === false) throw new TypeError('fetch failed')
      if (url.startsWith(`${BENCHDOG}/environments/production/audit`))
        return json(answer('benchdog/audit-production.json'))
      return json({ error: { code: 'NOT_FOUND' } }, 404)
    }) as typeof globalThis.fetch
    if (options.deployments) {
      const list = options.deployments
      deps.deployments = () => Promise.resolve(list)
    }
    return { app: createApp(deps), calls }
  }

  const get = async (app: ReturnType<typeof createApp>, login: string | null, query = '') => {
    const headers: Record<string, string> = { origin: ORIGIN }
    if (login)
      headers.authorization = `Bearer ${(await createSession(db, { login, node_id: `U_${login}` }, T0)).session}`
    return app.request(`/cycles${query}`, { headers })
  }

  it('answers 401 with no session, and 403 for a team of another user', async () => {
    const { app } = server()
    expect((await get(app, null)).status).toBe(401)
    expect((await get(app, 'joegaudet', '?team=WEB')).status).toBe(403)
    expect((await get(app, 'nobody')).status).toBe(403)
  })

  it('gives no feature for a team with no projection', async () => {
    await addMembers(db, [{ team: 'NEW', login: 'dee' }])
    const { app } = server()
    const body = (await (await get(app, 'dee')).json()) as CyclesAnswer
    expect(body).toMatchObject({ team: 'NEW', features: 0, current: null, cycles: [] })
  })

  it('reads an issue with no full estimate, and a state that the workflow does not have', async () => {
    await db
      .updateTable('tracker_issues')
      .set({ estimate_max: null })
      .where('issue', '=', 'r1')
      .execute()
    await db
      .updateTable('tracker_state_changes')
      .set({ to_state: 'gone' })
      .where('issue', '=', 'r1')
      .where('to_state', '=', 'done')
      .execute()
    // With no merge, the deployment does not make runner.cache Live.
    const { app } = server({
      deployments: [{ sha: 'a', at: T0 - DAY, environment: 'production', state: 'success' }],
    })
    const body = (await (await get(app, 'joegaudet')).json()) as CyclesAnswer
    expect(body.cycles.map(row => row.flag)).toEqual(['pr.claude-panel'])
    expect(body.features).toBe(4)
  })

  it('gives the cycles of the first team of the user, from each flag source', async () => {
    const { app } = server()
    const res = await get(app, 'joegaudet')
    expect(res.status).toBe(200)
    const body = (await res.json()) as CyclesAnswer
    expect(body.team).toBe('HAR')
    expect(body.features).toBe(4)
    expect(body.current).toMatchObject({
      flag: 'tracker.story-stick',
      source: 'benchdog',
      stage: 'rollout',
    })
    expect(body.cycles.map(row => [row.flag, row.source, row.halts])).toEqual([
      ['pr.claude-panel', 'benchdog', 0],
    ])
    expect(body.coverage).toEqual({ features: 1, withHalts: 1, silent: [] })
  })

  it('reads the steps of Waffle from the saved poll', async () => {
    const { app } = server({ benchdogUp: false })
    const body = (await (await get(app, 'joegaudet', '?team=HAR')).json()) as CyclesAnswer
    // With no Benchdog, the Waffle rollout is the feature now, and no feature is Live.
    expect(body.current).toMatchObject({ flag: 'flag:checkout.v2', source: 'waffle' })
    expect(body.current?.row.steps).toHaveLength(2)
    expect(body.current?.row.halts).toBeNull()
    expect(body.cycles).toEqual([])
  })

  it('gives a feature with no flag the Live time of its first good deploy', async () => {
    const { app } = server({
      deployments: [
        { sha: 'a1', environment: 'production', state: 'failure', at: T0 - 2.5 * DAY },
        { sha: 'a2', environment: 'production', state: 'success', at: T0 - 2 * DAY },
      ],
    })
    const body = (await (await get(app, 'joegaudet')).json()) as CyclesAnswer
    const cache = body.cycles.find(row => row.flag === 'runner.cache')
    expect(cache).toMatchObject({ source: 'deployments', build: 1, wait: 1, rollout: 0, total: 2 })
    expect(body.coverage.silent).toEqual(['deployments'])
  })

  it('sends no token and no URL of a source', async () => {
    const { app } = server()
    const res = await get(app, 'joegaudet')
    expect(res.status).toBe(200)
    const text = await res.text()
    expect(text).not.toContain(BENCHDOG_TOKEN)
    expect(text).not.toContain(WAFFLE_TOKEN)
    expect(text).not.toContain('https://')
  })
})
