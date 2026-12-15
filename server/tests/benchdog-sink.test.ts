// The audit sink of the Benchdog in the Kiln server (plan docs/plans/benchdog-iam.md, D6): each
// new entry of the audit log goes to `benchdogHook` in the process. No webhook secret and no
// HTTP call.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { createApp, type ServerDeps } from '../src/app.ts'
import { createSession } from '../src/sessions.ts'
import { addOwners, ENV, migratedDatabase, serverDeps, T0 } from './support.ts'

const PUBLIC = 'https://kiln-api.ember-workbench.dev'
const SOURCE = { ...ENV, KILN_PUBLIC_URL: PUBLIC }
const KEY = 'tracker.story-stick'

describe('the audit sink of the Benchdog in the server', () => {
  let db: KilnDatabase
  beforeEach(async () => {
    db = (await migratedDatabase()).db
    await addOwners('joe')
  }, 30_000)

  async function server(releaseFlag: (flag: string) => Promise<{ moved: string[] }>) {
    const made = serverDeps(db, [], SOURCE)
    const tracker = {
      movePullRequest: vi.fn(),
      releaseFlag: vi.fn(releaseFlag),
      fileOps: vi.fn(async () => null),
    }
    const app = createApp({ ...made.deps, tracker: tracker as unknown as ServerDeps['tracker'] })
    const { session } = await createSession(db, { login: 'joe', node_id: 'U_joe' }, T0)
    const call = (method: string, path: string, body: unknown) =>
      app.fetch(
        new Request(`${PUBLIC}/benchdog/api${path}`, {
          method,
          headers: { authorization: `Bearer ${session}`, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      )
    const put = (percentage: number) =>
      call('PUT', `/environments/production/flags/${KEY}`, {
        flag: { key: KEY, enabled: true, gates: { percentageOfActors: percentage } },
        reason: `Roll out to ${percentage}%`,
      })
    return { tracker, call, put, ...made }
  }

  it('sends a step of a rollout to the hook: the issues of the flag move', async () => {
    const { tracker, put, logs } = await server(async () => ({ moved: ['KLN-1'] }))
    expect((await put(25)).status).toBe(200)
    await vi.waitFor(() => expect(tracker.releaseFlag).toHaveBeenCalledTimes(1))
    expect(tracker.releaseFlag.mock.calls[0]![0]).toBe(KEY)
    await vi.waitFor(() =>
      expect(
        logs.some(line =>
          /^benchdog hook \d+ flag\.\w+ tracker\.story-stick: moved KLN-1/.test(line),
        ),
      ).toBe(true),
    )
    // The log names the entry, and never the reason of the change.
    expect(logs.join('\n')).not.toContain('Roll out to 25%')
  })

  it('files nothing for a kill: the deliberate halt of an owner', async () => {
    const { tracker, put, call } = await server(async () => ({ moved: [] }))
    await put(25)
    const kill = await call('POST', `/environments/production/flags/${KEY}/kill`, {
      reason: 'Stop it',
    })
    expect(kill.status).toBe(200)
    await vi.waitFor(() => expect(tracker.releaseFlag.mock.calls.length).toBeGreaterThan(0))
    expect(tracker.fileOps).not.toHaveBeenCalled()
  })

  it('keeps the write when the hook fails, and logs the failure with no content', async () => {
    const { put, logs } = await server(async () => {
      throw new Error('the room is down')
    })
    expect((await put(25)).status).toBe(200)
    await vi.waitFor(() =>
      expect(logs.some(line => line.startsWith('benchdog sink: entry'))).toBe(true),
    )
    expect(logs.find(line => line.startsWith('benchdog sink: entry'))).toMatch(
      /^benchdog sink: entry \d+ failed$/,
    )
  })
})
