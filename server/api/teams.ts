// GET /teams, the teams of the user (Kiln Tracker WI-13), and the POST routes of Linear-backed
// teams and imports under /teams (WI-24), as a Vercel function.
import { startServer } from '../src/start.ts'
import { withoutApiPrefix } from '../src/vercel.ts'

const handler = async (request: Request) => withoutApiPrefix(await startServer())(request)

export const GET = handler
export const POST = handler
export const OPTIONS = handler
