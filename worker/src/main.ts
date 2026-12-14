// The start of the worker as a Node process (Railway). `pnpm --filter @kiln/worker bundle` bundles
// this file to dist/main.mjs, and worker/Dockerfile runs it. Railway sets PORT.
import { createNodeServer } from './node.js'

const port = Number(process.env.PORT ?? 3000)

const server = createNodeServer({
  fetch: (input, init) => globalThis.fetch(input, init),
  env: process.env,
  now: () => Date.now(),
  log: line => console.log(line),
})
server.listen(port, '0.0.0.0', () => {
  const address = server.address()
  console.log(
    `kiln worker: listens on port ${typeof address === 'object' && address ? address.port : port}`,
  )
})
