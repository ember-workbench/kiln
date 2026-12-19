// The start of a Kiln server of your own (Kiln Tracker FR-30): `docker compose up` runs this file.
// It starts the database first, so the migrations run before the port opens. Then it serves the
// routes and the rooms on one port, and polls the flags each 5 minutes when CRON_SECRET is set.
import { readServerEnv, readStandaloneEnv } from './config.ts'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { withFrontend } from './frontend.ts'
import { cronRequest, POLL_MS, standaloneServer } from './standalone.ts'
import { startRooms, startServer } from './start.ts'

const env = readServerEnv(process.env)
const own = readStandaloneEnv(process.env)

const app = await startServer()
const rooms = await startRooms()
const frontend = fileURLToPath(new URL('./frontend', import.meta.url))
const web = existsSync(frontend) ? withFrontend(app, frontend, env.KILN_PUBLIC_URL) : app
const running = await standaloneServer({ app: web, rooms }).listen(own.PORT, own.HOST)
console.log(`kiln server: listens on ${running.url}`)

const poll = cronRequest(env.CRON_SECRET)
if (poll)
  setInterval(() => {
    Promise.resolve(app.fetch(poll.clone())).then(
      (res: Response) =>
        res.status !== 200 && console.error(`kiln server: the poll gave ${res.status}`),
      (error: unknown) => console.error(`kiln server: the poll failed: ${String(error)}`),
    )
  }, POLL_MS).unref()

for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => void running.close().then(() => process.exit(0)))
