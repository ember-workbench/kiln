// The start of a Vercel instance: each part starts once, and a start that fails runs again at
// the next request, so one failed cold start does not stop the instance.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MIGRATIONS } from '@kiln/db'
import { once, startServer } from '../src/start.ts'

describe('once', () => {
  it('runs a start that succeeds one time, also for two calls at the same time', async () => {
    let runs = 0
    const start = once(async () => ++runs)
    const [first, second] = await Promise.all([start({}), start({})])
    expect([first, second, await start({})]).toEqual([1, 1, 1])
    expect(runs).toBe(1)
  })

  it('runs a start again after it failed', async () => {
    let runs = 0
    const start = once(async () => {
      runs += 1
      if (runs === 1) throw new Error('the database did not answer')
      return 'started'
    })
    await expect(start({})).rejects.toThrow('the database did not answer')
    expect(await start({})).toBe('started')
    expect(runs).toBe(2)
  })
})

// WI-4: the server runs the migrations at the start. It needs a real pool, so it runs only on a
// Postgres server. CI sets KILN_TEST_DATABASE_URL to its Postgres service.
const url = process.env.KILN_TEST_DATABASE_URL
describe.skipIf(!url)('the start on a Postgres server', () => {
  afterEach(() => void vi.restoreAllMocks())

  it('runs the migrations, then GET /health gives the last one', async () => {
    const log = vi.spyOn(console, 'log').mockReturnValue()
    const app = await startServer({ KILN_DATABASE_URL: url, KILN_ALLOWED_ORIGINS: 'kiln://app' })
    const res = await app.fetch(new Request('https://kiln-server.vercel.app/health'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok', migration: Object.keys(MIGRATIONS).at(-1) })
    // One time, at the start: the check of the app of a sign-in is off.
    const settings = log.mock.calls.flat().filter(line => String(line).includes('KILN_CLIENT_ID'))
    expect(settings).toEqual(['kiln server: set KILN_CLIENT_ID and KILN_CLIENT_SECRET'])
  }, 30_000)
})
