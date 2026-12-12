// POST /metrics, the counters and timings of each flag variation (Kiln Tracker FR-18, WI-18), as
// a Vercel function.
import { startServer } from '../src/start.ts'
import { withoutApiPrefix } from '../src/vercel.ts'

const handler = async (request: Request) => withoutApiPrefix(await startServer())(request)

export const POST = handler
export const OPTIONS = handler
