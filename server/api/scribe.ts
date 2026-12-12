// POST /scribe/search-results, the search of the palette across teams (Kiln Tracker WI-21), as a
// Vercel function.
import { startServer } from '../src/start.ts'
import { withoutApiPrefix } from '../src/vercel.ts'

const handler = async (request: Request) => withoutApiPrefix(await startServer())(request)

export const POST = handler
export const OPTIONS = handler
