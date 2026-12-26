// The start of a Kiln server of your own (Kiln Tracker FR-30): `docker compose up` runs this file.
// It starts Benchdog Observe first (with KILN_OTLP_ENDPOINT), then the database, so the
// migrations run before the port opens. Then it serves the routes and the rooms on one port, and
// polls the flags each 5 minutes when CRON_SECRET is set.
import { readServerEnv, readStandaloneEnv } from './config.ts'
import { cronRequest, POLL_MS, standaloneServer } from './standalone.ts'
import { startRooms, startServer } from './start.ts'
import { logError, logLine, startServerTelemetry } from './telemetry.ts'

const env = readServerEnv(process.env)
const own = readStandaloneEnv(process.env)
const telemetry = startServerTelemetry(process.env)

const app = await startServer()
const rooms = await startRooms()
const running = await standaloneServer({ app, rooms }).listen(own.PORT, own.HOST)
logLine(`kiln server: listens on ${running.url}`)

const poll = cronRequest(env.CRON_SECRET)
if (poll)
  setInterval(() => {
    Promise.resolve(app.fetch(poll.clone())).then(
      (res: Response) => res.status !== 200 && logError(`kiln server: the poll gave ${res.status}`),
      (error: unknown) => logError(`kiln server: the poll failed: ${String(error)}`),
    )
  }, POLL_MS).unref()

for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(
    signal,
    () =>
      void running
        .close()
        .then(() => telemetry?.shutdown())
        .then(() => process.exit(0)),
  )
