// POST /mcp, the MCP tools of an agent (Kiln Tracker FR-28, WI-25), as a Vercel function.
import { startServer } from '../src/start.ts'
import { withoutApiPrefix } from '../src/vercel.ts'

const handler = async (request: Request) => withoutApiPrefix(await startServer())(request)

export const GET = handler
export const POST = handler
export const DELETE = handler
export const OPTIONS = handler
