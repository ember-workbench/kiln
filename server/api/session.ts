// POST /session as a Vercel function. Each file of `api/` passes the request to the same routes.
import { startServer } from '../src/start.ts'
import { withoutApiPrefix } from '../src/vercel.ts'

const handler = async (request: Request) => withoutApiPrefix(await startServer())(request)

export const GET = handler
export const POST = handler
export const OPTIONS = handler
