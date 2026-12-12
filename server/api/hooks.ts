// POST /hooks/github, the pull request events of the Kiln GitHub App (Kiln Tracker WI-15), as a
// Vercel function.
import { startServer } from '../src/start.ts'
import { withoutApiPrefix } from '../src/vercel.ts'

export const POST = async (request: Request) => withoutApiPrefix(await startServer())(request)
