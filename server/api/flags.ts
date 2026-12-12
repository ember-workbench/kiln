// GET /flags, the flags of Kiln for the app (Kiln Tracker FR-2), as a Vercel function.
import { startServer } from '../src/start.ts'
import { withoutApiPrefix } from '../src/vercel.ts'

const handler = async (request: Request) => withoutApiPrefix(await startServer())(request)

export const GET = handler
export const OPTIONS = handler
