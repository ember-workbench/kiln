// The start of the worker as a Node process (Railway). `pnpm --filter @kiln/worker bundle` bundles
// this file to dist/main.mjs, and worker/Dockerfile runs it. Railway sets PORT. Benchdog Observe
// starts first, when KILN_OTLP_ENDPOINT is set.
import { emitLog } from '@kiln/telemetry/spans'
import { createNodeServer } from './node.js'
import { startWorkerTelemetry } from './telemetry.js'

const telemetry = startWorkerTelemetry(process.env)
const port = Number(process.env.PORT ?? 3000)

const server = createNodeServer({
  fetch: (input, init) => globalThis.fetch(input, init),
  env: process.env,
  now: () => Date.now(),
  log: line => {
    console.log(line)
    emitLog(line)
  },
})
server.listen(port, '0.0.0.0', () => {
  const address = server.address()
  console.log(
    `kiln worker: listens on port ${typeof address === 'object' && address ? address.port : port}`,
  )
})

for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    server.close()
    void Promise.resolve(telemetry?.shutdown()).then(() => process.exit(0))
  })
