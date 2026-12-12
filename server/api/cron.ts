// GET /cron/flags, the poll of the flag sources, as a Vercel function. The cron job of
// vercel.json calls it every 5 minutes with the CRON_SECRET of the project.
import { startServer } from '../src/start.ts'
import { withoutApiPrefix } from '../src/vercel.ts'

const handler = async (request: Request) => withoutApiPrefix(await startServer())(request)

export const GET = handler
