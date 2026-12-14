// A Kiln server of your own (Kiln Tracker FR-30): one Node HTTP server for the routes of the app
// and the Dovetail rooms, as the Docker image runs it. The test listens on 127.0.0.1 only.
import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseManifest } from '@till-ts/core/manifest'
import { flagManifest } from '@kiln/flags'
import { MIGRATIONS } from '@kiln/db'
import { createApp } from '../src/app.ts'
import {
  readServerEnv,
  readStandaloneEnv,
  serverManifest,
  standaloneManifest,
} from '../src/config.ts'
import { createRooms } from '../src/rooms.ts'
import { cronRequest, standaloneServer, type Standalone } from '../src/standalone.ts'
import { migratedDatabase, serverDeps, T0, testGrants } from './support.ts'

describe('the server of your own', () => {
  let running: Standalone | undefined
  afterEach(async () => {
    await running?.close()
    running = undefined
  })

  it('serves the routes of the app and the Dovetail rooms on one port', async () => {
    const { db, pglite } = await migratedDatabase()
    const { deps } = serverDeps(db, [])
    const rooms = await createRooms({
      grants: testGrants(),
      db,
      stores: pglite,
      listener: pglite,
      now: () => T0,
      log: () => {},
    })
    running = await standaloneServer({ app: createApp(deps), rooms: rooms.server }).listen(
      0,
      '127.0.0.1',
    )
    const health = await fetch(`${running.url}/health`)
    expect(health.status).toBe(200)
    expect(await health.json()).toEqual({
      status: 'ok',
      migration: Object.keys(MIGRATIONS).at(-1),
    })
    // The Dovetail routes answer under /dovetail: no token gives 401, not the 404 of the app.
    const notifications = await fetch(`${running.url}/dovetail/notifications`)
    expect(notifications.status).toBe(401)
    expect((await fetch(`${running.url}/nothing`)).status).toBe(404)
  }, 30_000)

  it('makes the request of the cron job with the secret, or none with no secret', () => {
    const request = cronRequest('s3cret')
    expect(new URL(request!.url).pathname).toBe('/cron/flags')
    expect(request!.headers.get('authorization')).toBe('Bearer s3cret')
    expect(cronRequest(undefined)).toBeNull()
  })
})

describe('the settings of the server of your own', () => {
  it('reads the port, the host and the cron secret through Till, with defaults', () => {
    const base = { KILN_DATABASE_URL: 'postgres://x', KILN_ALLOWED_ORIGINS: 'https://a.test' }
    const plain = { ...readServerEnv(base), ...readStandaloneEnv(base) }
    expect([plain.PORT, plain.HOST, plain.CRON_SECRET]).toEqual([3000, '0.0.0.0', undefined])
    const own = { ...base, PORT: '8080', HOST: '127.0.0.1', CRON_SECRET: 's' }
    const set = { ...readServerEnv(own), ...readStandaloneEnv(own) }
    expect([set.PORT, set.HOST, set.CRON_SECRET]).toEqual([8080, '127.0.0.1', 's'])
  })
})

describe('till.yml and compose.yaml', () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const manifestKeys = [
    ...Object.keys(serverManifest.keys),
    ...Object.keys(standaloneManifest.keys),
    ...Object.keys(flagManifest.keys),
  ].sort()

  it('till.yml lists each key of the server and of the flag sources, and no other key', () => {
    const parsed = parseManifest(read('till.yml'))
    expect(parsed.errors).toEqual([])
    expect(parsed.manifest!.keys.map(key => key.name).sort()).toEqual(manifestKeys)
  })

  it('the Compose file sets only keys of the manifest, and plain Postgres with no TLS', () => {
    const compose = read('compose.yaml')
    const keys = [...compose.matchAll(/^ {6}([A-Z][A-Z0-9_]+):/gm)].map(m => m[1]!)
    const serverKeys = keys.filter(key => key.startsWith('KILN_') || key === 'CRON_SECRET')
    expect(serverKeys.length).toBeGreaterThan(0)
    for (const key of serverKeys) expect(manifestKeys).toContain(key)
    expect(compose).toMatch(/KILN_DATABASE_TLS: 'off'/)
    expect(compose).toMatch(/condition: service_healthy/)
  })
})
