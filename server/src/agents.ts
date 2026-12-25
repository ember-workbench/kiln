// Agents take ready work (Kiln Tracker FR-28, WI-25):
//
// - POST /teams/:team/agents (owners): a token for the agent `agent:<name>` of the team. The
//   answer has the token one time. The table keeps only its SHA-256.
// - POST /teams/:team/agents/:name/revoke (owners): the token stops.
// - POST /mcp (agent token): the MCP tools kiln_ready_issues, kiln_issue, kiln_take_issue and
//   kiln_comment_issue, on Streamable HTTP with no session (MCP 2025-06-18, "Transports":
//   https://modelcontextprotocol.io/specification/2025-06-18/basic/transports). The server writes
//   each change as the agent. `checkChange` refuses Done, and an agent has no tool to merge or
//   approve.
import { createHash, randomBytes } from 'node:crypto'
import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
} from '@modelcontextprotocol/sdk/types.js'
import type { KilnDatabase } from '@kiln/db'
import { defineValue, orMissing, readValue, text } from '@kiln/github'
import type { ServerDeps } from './app.ts'
import { teamParam } from './members.ts'
import type { Tracker } from './tracker.ts'
import type { Need } from './access.ts'
import { Permission } from './policy.ts'

export type AgentTracker = Pick<
  Tracker,
  'agentReadyIssues' | 'agentIssue' | 'agentTake' | 'agentComment'
>

/** The Dovetail maps of the comment threads in an issue text (`@dovetail-ts/tiptap`). */
export const AGENT_THREADS = 'dovetail:threads'
export const AGENT_COMMENTS = 'dovetail:comments'

/** A name of an agent. The ID `agent:<name>` is never a GitHub login: a login has no colon. */
const NAME = /^[a-z0-9][a-z0-9-]{0,31}$/
export const agentId = (name: string) => `agent:${name}`

const digestOf = (token: string) => createHash('sha256').update(token).digest('hex')

/** The agent and the team of a token, or null. */
export async function findAgent(
  db: KilnDatabase,
  token: string,
): Promise<{ agent: string; team: string } | null> {
  const row = await db
    .selectFrom('kiln_agent_tokens')
    .select(['agent', 'team'])
    .where('digest', '=', digestOf(token))
    .executeTakeFirst()
  return row ?? null
}

/** A new token for the agent of the team. It replaces the old token of the agent. */
async function createAgentToken(
  db: KilnDatabase,
  input: { team: string; agent: string; owner: string; at: Date },
): Promise<string> {
  const token = `a_${randomBytes(24).toString('base64url')}`
  await db.transaction().execute(async trx => {
    await trx
      .deleteFrom('kiln_agent_tokens')
      .where('team', '=', input.team)
      .where('agent', '=', input.agent)
      .execute()
    await trx
      .insertInto('kiln_agent_tokens')
      .values({
        digest: digestOf(token),
        team: input.team,
        agent: input.agent,
        created_by: input.owner,
        created_at: input.at,
      })
      .execute()
  })
  return token
}

const NameValue = defineValue<{ name: string }>('agent-token-request', { name: text() })
const TeamValue = defineValue<{ team?: string }>('agent-team-arguments', {
  team: orMissing(text()),
})
const KeyValue = defineValue<{ key: string }>('agent-issue-arguments', { key: text() })
const CommentValue = defineValue<{ key: string; body: string }>('agent-comment-arguments', {
  key: text(),
  body: text(),
})

/** The tools of an agent, with the JSON Schema of their arguments. */
const TOOLS = [
  {
    name: 'kiln_ready_issues',
    description:
      'The ready issues of the team, in order of rank: Todo, three estimates, no open blocker and nobody on it.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        team: { type: 'string', description: 'The key of the team, for example KLN.' },
      },
    },
  },
  {
    name: 'kiln_issue',
    description: 'One issue of the team, by its key, for example KLN-12.',
    inputSchema: {
      type: 'object' as const,
      properties: { key: { type: 'string' } },
      required: ['key'],
    },
  },
  {
    name: 'kiln_take_issue',
    description:
      'Takes a ready issue: you become the assignee, and the issue moves to In progress. When you open a pull request with the key, the issue moves to In review. You cannot move an issue to Done.',
    inputSchema: {
      type: 'object' as const,
      properties: { key: { type: 'string' } },
      required: ['key'],
    },
  },
  {
    name: 'kiln_comment_issue',
    description: 'Adds a comment of the agent to an issue.',
    inputSchema: {
      type: 'object' as const,
      properties: { key: { type: 'string' }, body: { type: 'string', minLength: 1 } },
      required: ['key', 'body'],
    },
  },
]

/** A tool error: the agent reads the words. */
export class ToolError extends Error {}

const answer = (body: unknown, isError = false): CallToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(body) }],
  ...(isError ? { isError: true } : {}),
})

/** The arguments of a tool as a Millwork value, or a tool error. */
function argsOf<W>(cls: Parameters<typeof readValue<W>>[0], args: unknown, words: string): W {
  try {
    return readValue(cls, args ?? {}).value as W
  } catch {
    throw new ToolError(words)
  }
}

/** One tool: its answer for the arguments that the agent sent. */
type Tool = (tracker: AgentTracker, agent: AgentOfTeam, args: unknown) => Promise<unknown>

interface AgentOfTeam {
  agent: string
  team: string
}

const keyOf = (args: unknown) => argsOf(KeyValue, args, 'Send { "key": "KLN-12" }').key

const RUN = new Map<string, Tool>([
  [
    'kiln_ready_issues',
    async (tracker, { team }, args) => {
      const asked = argsOf(TeamValue, args, 'Send { "team": "KLN" }, or no team').team
      if (asked !== undefined && asked !== team)
        throw new ToolError(`This agent token is for the team ${team}.`)
      return { team, issues: await tracker.agentReadyIssues(team) }
    },
  ],
  [
    'kiln_issue',
    async (tracker, { team }, args) => {
      const key = keyOf(args)
      const issue = await tracker.agentIssue(team, key)
      if (!issue) throw new ToolError(`No issue ${key} in the team ${team}.`)
      return issue
    },
  ],
  [
    'kiln_take_issue',
    async (tracker, { team, agent }, args) => tracker.agentTake(team, keyOf(args), agent),
  ],
  [
    'kiln_comment_issue',
    async (tracker, { team, agent }, args) => {
      const words = 'Send { "key": "KLN-12", "body": "<the comment>" }'
      const { key, body } = argsOf(CommentValue, args, words)
      if (body.trim() === '') throw new ToolError(words)
      return tracker.agentComment(team, key, agent, body)
    },
  ],
])

/** The MCP server of one request of an agent. It keeps no session (a Vercel function). */
function mcpServer(tracker: AgentTracker, agent: AgentOfTeam): Server {
  const server = new Server({ name: 'kiln', version: '1.0.0' }, { capabilities: { tools: {} } })
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }))
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    try {
      const run = RUN.get(params.name)
      if (!run) throw new ToolError(`No tool ${params.name}`)
      return answer(await run(tracker, agent, params.arguments))
    } catch (error) {
      if (error instanceof ToolError) return answer({ error: error.message }, true)
      throw error
    }
  })
  return server
}

interface Guards {
  need: Need
}

export function agentRoutes(app: Hono, deps: ServerDeps, guards: Guards): void {
  app.post('/teams/:team/agents', async c => {
    const owner = await guards.need(c, Permission.AgentCreate, 'Owners only', c.req.param('team'))
    const team = teamParam(c.req.param('team'))
    let name: string
    try {
      name = readValue(NameValue, await c.req.json()).value.name
    } catch {
      name = ''
    }
    if (!NAME.test(name))
      throw new HTTPException(400, {
        message: 'Send { "name": "<a name>" }: 1 to 32 lower case letters, digits and -',
      })
    const agent = agentId(name)
    const token = await createAgentToken(deps.db, { team, agent, owner, at: new Date(deps.now()) })
    deps.log(`agent token ${team} ${agent} by ${owner}`)
    return c.json({ team, agent, token })
  })

  app.post('/teams/:team/agents/:name/revoke', async c => {
    await guards.need(c, Permission.AgentRevoke, 'Owners only', c.req.param('team'))
    await deps.db
      .deleteFrom('kiln_agent_tokens')
      .where('team', '=', teamParam(c.req.param('team')))
      .where('agent', '=', agentId(c.req.param('name')))
      .execute()
    return c.body(null, 204)
  })

  app.all('/mcp', async c => {
    const token = /^Bearer (a_\S+)$/.exec(c.req.header('authorization') ?? '')?.[1]
    const agent = token ? await findAgent(deps.db, token) : null
    if (!agent) throw new HTTPException(401, { message: 'Send the token of an agent' })
    const tracker = deps.tracker as Partial<AgentTracker> | undefined
    if (!tracker?.agentReadyIssues)
      throw new HTTPException(503, { message: 'The server has no tracker' })
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    await mcpServer(tracker as AgentTracker, agent).connect(transport)
    return transport.handleRequest(c.req.raw)
  })
}
