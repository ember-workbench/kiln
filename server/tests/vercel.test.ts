// The server as Vercel functions: vercel.json sends /session and /health to `api/`, so a
// function can see the path with the /api prefix. The handler removes it, as in the worker.
import { beforeAll, describe, expect, it } from 'vitest'
import type { KilnDatabase } from '@kiln/db'
import { withoutApiPrefix } from '../src/vercel.ts'
import { migratedDatabase, serverDeps } from './support.ts'
import { createApp } from '../src/app.ts'

describe('the Vercel adapter', () => {
  let db: KilnDatabase
  beforeAll(async () => {
    db = (await migratedDatabase()).db
  }, 30_000)

  it('serves /api/health as /health', async () => {
    const { deps, logs } = serverDeps(db, [])
    const res = await withoutApiPrefix(createApp(deps))(
      new Request('https://kiln-server.vercel.app/api/health'),
    )
    expect(res.status).toBe(200)
    expect(logs[0]).toMatch(/^GET \/health 200/)
  })
})

describe('vercel.json', () => {
  it('sends each path of its rewrites to a function of api/, and polls the flags with a cron job', async () => {
    const { readFileSync, existsSync } = await import('node:fs')
    const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
      rewrites: { source: string; destination: string }[]
      crons: { path: string }[]
    }
    for (const { destination } of config.rewrites)
      expect(existsSync(new URL(`..${destination}.ts`, import.meta.url))).toBe(true)
    const sources = config.rewrites.map(rewrite => rewrite.source)
    // Each rewrite, so one that goes away fails here. The app has routes with no rewrite.
    expect(sources).toEqual([
      '/session',
      '/health',
      '/dovetail/:path*',
      '/flags',
      '/metrics',
      '/teams',
      '/teams/:path*',
      '/operate',
      '/operate/:path*',
      '/export',
      '/scribe/:path*',
      '/hooks/:path*',
      '/cron/flags',
      '/mcp',
    ])
    // The Linear link, the Linear edits and the imports are POST routes under /teams (WI-24).
    const teams = await import('../api/teams.ts')
    expect(typeof teams.POST).toBe('function')
    // The MCP tools of an agent (WI-25): Streamable HTTP with no session sends POST and GET.
    const mcp = await import('../api/mcp.ts')
    expect([typeof mcp.POST, typeof mcp.GET]).toEqual(['function', 'function'])
    expect(config.crons).toEqual([{ path: '/cron/flags', schedule: '*/5 * * * *' }])
    expect(sources).toContain(config.crons[0]!.path)
  })
})
